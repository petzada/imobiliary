"""E04-02: regras de altura e classe, e o passo inteiro sobre um Parquet sintético."""

import json
from unittest import mock

import duckdb
from shapely.geometry import box

from ibge.municipios import MARGIN_METERS, save_municipality
from lib import http
from lib.cache import read_json
from predios import extract, rules, source
from tests.support import WEST_TOWN, CacheTestCase

RELEASE = "2026-11-18.0"
CODE = "3547809"


class HeightTest(CacheTestCase):
    def test_height_then_floors_then_default_by_class(self):
        cases = [
            (("house", None, 80, 4.26, 3), ("casa", "overture", 4.3, "altura")),
            (("house", None, 80, None, 3), ("casa", "overture", 9.3, "pavimentos")),
            (("house", None, 80, None, None), ("casa", "overture", 6.0, "padrao")),
            (("apartments", None, 500, None, None), ("predio", "overture", 18.0, "padrao")),
            (("residential", None, 90, None, None), ("predio", "overture", 18.0, "padrao")),
            (("retail", None, 90, None, None), ("comercial", "overture", 8.0, "padrao")),
            (("warehouse", "commercial", 900, None, None), ("industrial", "overture", 10.0, "padrao")),
            (("garage", "residential", 20, None, None), ("outro", "overture", 3.0, "padrao")),
            (("school", "education", 900, None, None), ("outro", "overture", 6.0, "padrao")),
        ]
        for args, expected in cases:
            self.assertEqual(rules.describe(*args), expected, args)

    def test_implausible_values_fall_to_the_next_step(self):
        self.assertEqual(rules.real_height(0.05, 2), (6.2, "pavimentos"))
        self.assertEqual(rules.real_height(900.0, None), (None, "padrao"))
        self.assertEqual(rules.real_height(None, 400), (None, "padrao"))

    def test_without_a_class_the_footprint_and_height_decide(self):
        cases = [
            ((None, None, 120, None), ("casa", "inferida")),
            ((None, None, 1200, None), ("outro", "inferida")),
            ((None, None, 120, 15.0), ("predio", "inferida")),
            ((None, "residential", 1200, None), ("predio", "inferida")),
            ((None, "commercial", 120, None), ("comercial", "overture")),
            ((None, "religious", 120, None), ("outro", "overture")),
        ]
        for args, expected in cases:
            self.assertEqual(rules.classify(*args), expected, args)

    def test_satellite_estimates_never_become_heights(self):
        self.assertIsNone(rules.trusted(12.0, "Google Open Buildings"))
        self.assertIsNone(rules.trusted(12.0, "Microsoft ML Buildings"))
        self.assertEqual(rules.trusted(12.0, "OpenStreetMap"), 12.0)


def square(lon, lat, side=0.0001):
    return box(lon, lat, lon + side, lat + side)


def write_overture(path, buildings) -> None:
    """Parquet no formato do tema `buildings` do Overture, só com as colunas lidas."""
    path.parent.mkdir(parents=True, exist_ok=True)
    rows = []
    for building in buildings:
        shape = building["shape"]
        west, south, east, north = shape.bounds
        sources = building.get("sources", [("", "OpenStreetMap")])
        listed = ", ".join(f"{{'property': '{prop}', 'dataset': '{name}'}}" for prop, name in sources)
        optional = {
            key: "NULL" if building.get(key) is None else repr(building[key])
            for key in ("subtype", "class", "height", "num_floors", "is_underground")
        }
        rows.append(
            f"SELECT '{building['id']}' AS id, "
            f"ST_GeomFromWKB(from_hex('{shape.wkb_hex}')) AS geometry, "
            f"{{'xmin': {west}, 'xmax': {east}, 'ymin': {south}, 'ymax': {north}}} AS bbox, "
            f"[{listed}] AS sources, {optional['subtype']}::VARCHAR AS subtype, "
            f"{optional['class']}::VARCHAR AS class, {optional['height']}::DOUBLE AS height, "
            f"{optional['num_floors']}::INTEGER AS num_floors, "
            f"{optional['is_underground']}::BOOLEAN AS is_underground"
        )
    duckdb.connect().execute(f"COPY ({' UNION ALL '.join(rows)}) TO {source.quoted(path)} (FORMAT parquet)")


def write_index(path, files) -> None:
    """Índice STAC da release: coleção, bbox e endereço de cada arquivo."""
    path.parent.mkdir(parents=True, exist_ok=True)
    rows = [
        f"SELECT '{collection}' AS collection, "
        f"{{'xmin': {west}, 'ymin': {south}, 'xmax': {east}, 'ymax': {north}}} AS bbox, "
        f"{{'aws': {{'alternate': {{'s3': {{'href': {source.quoted(file)}}}}}}}}} AS assets"
        for collection, (west, south, east, north), file in files
    ]
    duckdb.connect().execute(f"COPY ({' UNION ALL '.join(rows)}) TO {source.quoted(path)} (FORMAT parquet)")


# WEST_TOWN vai de -46.54 a -46.53; a margem de 2 km alcança cerca de -46.51.
BUILDINGS = [
    {"id": "casa", "shape": square(-46.535, -23.655), "class": "house", "height": 5.5},
    {"id": "andares", "shape": square(-46.536, -23.655), "class": "apartments", "num_floors": 10},
    {"id": "anonimo", "shape": square(-46.537, -23.655), "sources": [("", "Google Open Buildings")]},
    {
        "id": "satelite",
        "shape": square(-46.538, -23.655),
        "height": 40.0,
        "sources": [("", "OpenStreetMap"), ("/properties/height", "Microsoft ML Buildings")],
    },
    {"id": "margem", "shape": square(-46.520, -23.655), "class": "industrial"},
    {"id": "longe", "shape": square(-46.400, -23.655), "class": "house"},
    {"id": "subsolo", "shape": square(-46.534, -23.655), "is_underground": True},
]


class ExtractTest(CacheTestCase):
    def setUp(self):
        super().setUp()
        meta = {"codigoIbge": CODE, "nome": "Santo André", "uf": "SP", "marginMeters": MARGIN_METERS}
        save_municipality(meta, WEST_TOWN)
        # O "S3" do teste é um arquivo local: o mesmo índice e filtro, sem rede nem extensão.
        self.file = self.folder / "s3" / "building.parquet"
        write_overture(self.file, BUILDINGS)
        around = (-47.0, -24.0, -46.0, -23.0)
        write_index(
            source.index_path(RELEASE),
            [
                ("building", around, self.file),
                ("building", (10.0, 10.0, 11.0, 11.0), self.folder / "outro-continente.parquet"),
                ("building_part", around, self.folder / "partes.parquet"),
            ],
        )
        self.messages = []

    def run_extract(self, **options):
        return extract.extract([CODE], release=RELEASE, log=self.messages.append, **options)

    def rows(self):
        path = source.quoted(extract.output_path(CODE))
        cursor = duckdb.connect().execute(f"SELECT * EXCLUDE (geometry, bbox) FROM read_parquet({path})")
        names = [column[0] for column in cursor.description]
        return {row[0]: dict(zip(names, row)) for row in cursor.fetchall()}

    def test_writes_geoparquet_with_the_buildings_of_the_area(self):
        self.assertEqual(self.run_extract(), [CODE])
        rows = self.rows()
        self.assertEqual(sorted(rows), ["andares", "anonimo", "casa", "margem", "satelite"])
        self.assertEqual(
            {key: (r["class"], r["render_height"], r["altura_fonte"]) for key, r in rows.items()},
            {
                "casa": ("casa", 5.5, "altura"),
                "andares": ("predio", 31.0, "pavimentos"),
                "anonimo": ("casa", 6.0, "padrao"),
                "satelite": ("casa", 6.0, "padrao"),
                "margem": ("industrial", 10.0, "padrao"),
            },
        )
        self.assertEqual([key for key, r in rows.items() if not r["no_municipio"]], ["margem"])
        self.assertAlmostEqual(rows["casa"]["area_m2"], 113, delta=3)

        path = source.quoted(extract.output_path(CODE))
        geo = duckdb.connect().execute(
            f"SELECT value FROM parquet_kv_metadata({path}) WHERE key = 'geo'::BLOB"
        ).fetchone()
        self.assertEqual(json.loads(geo[0])["primary_column"], "geometry")

    def test_report_counts_only_what_is_inside_the_boundary(self):
        self.run_extract()
        report = read_json(extract.output_path(CODE).with_suffix(".json"))
        self.assertEqual((report["predios"], report["prediosComMargem"]), (4, 5))
        self.assertEqual(report["alturaPorOrigem"], {"altura": 1, "pavimentos": 1, "padrao": 2})
        self.assertEqual((report["pctAlturaMedida"], report["pctComDadoReal"]), (25.0, 50.0))
        self.assertEqual(report["classes"], {"casa": 3, "predio": 1})
        self.assertIn("Google Open Buildings (CC BY 4.0)", report["atribuicoes"])
        self.assertIn("| Santo André | 4 | 5 | 25.0% | 25.0% | 50.0% |", extract.table([CODE]))

    def test_second_run_does_nothing_and_works_offline(self):
        self.run_extract()
        self.assertEqual(self.run_extract(offline=True), [])
        self.assertEqual(extract.extract([CODE], offline=True, log=self.messages.append), [])
        before = self.rows()
        self.assertEqual(self.run_extract(offline=True, force=True), [CODE])
        self.assertEqual(self.rows(), before)

    def test_reads_only_the_building_files_that_touch_the_area(self):
        files = source.files_for(duckdb.connect(), RELEASE, WEST_TOWN.bounds, offline=True)
        self.assertEqual(files, [self.file.as_posix()])
        with self.assertRaisesRegex(RuntimeError, "não tem arquivo"):
            source.files_for(duckdb.connect(), RELEASE, (0.0, 0.0, 1.0, 1.0), offline=True)

    def test_offline_without_the_source_fails_with_a_clear_message(self):
        with self.assertRaisesRegex(RuntimeError, "--offline"):
            self.run_extract(offline=True)
        with self.assertRaisesRegex(RuntimeError, "--offline"):
            source.latest_release(offline=True)
        with self.assertRaisesRegex(RuntimeError, "--offline"):
            source.files_for(duckdb.connect(), "2000-01-01.0", WEST_TOWN.bounds, offline=True)

    def test_latest_release_comes_from_the_official_catalog(self):
        get = self.patch(mock.patch.object(http, "get"))
        get.return_value.json.return_value = {"latest": RELEASE}
        self.assertEqual(source.latest_release(), RELEASE)
        get.assert_called_once_with(source.CATALOG_URL)

    def test_empty_municipality_is_an_error(self):
        only_margin = [b for b in BUILDINGS if b["id"] == "margem"]
        write_overture(self.file, only_margin)
        with self.assertRaisesRegex(RuntimeError, "nenhum prédio"):
            self.run_extract()
        self.assertFalse(extract.output_path(CODE).exists())

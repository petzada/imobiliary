"""E04-04: sem rede. A prova dos perfis roda o Planetiler de verdade sobre um mapa sintético e
precisa do Java 21 e do jar no cache compartilhado; sem eles, só ela é pulada."""

import hashlib
import shutil
import unittest
from unittest import mock

import duckdb
import osmium
import requests
from osmium.osm.mutable import Node, Way
from shapely.geometry import box

from entorno import build as surroundings
from ibge.municipios import MARGIN_METERS, ensure_municipality, save_municipality
from lib import planetiler
from lib.cache import read_json, write_json
from lib.mvt import read_tile
from lib.tiles import tile_of
from osm.extract import extract_path
from predios import extract as buildings
from predios import source
from tests.support import WEST_TOWN, CacheTestCase
from vetor import build, selecao

# Lido antes de os testes trocarem o cache por um temporário.
REAL_JAR = planetiler.jar_path()
CAN_RUN = REAL_JAR.exists() and shutil.which("java") is not None

CODE, NEAR = "3547809", "3548708"
NEAR_TOWN = box(-46.52, -23.66, -46.51, -23.65)  # a ~1 km do oeste: as margens se sobrepõem


def gers(number: int) -> str:
    return f"00000000-0000-4000-8000-{number:012x}"


def town(code: str, boundary) -> None:
    meta = {"codigoIbge": code, "nome": f"Cidade {code}", "uf": "SP", "marginMeters": MARGIN_METERS}
    save_municipality(meta, boundary)


def write_buildings(code: str, rows) -> None:
    """GeoParquet no formato do E04-02. Cada linha: (número, lon, lat, lado, classe, altura, dentro)."""
    path = buildings.output_path(code)
    path.parent.mkdir(parents=True, exist_ok=True)
    selects = []
    for number, lon, lat, side, kind, height, inside in rows:
        shape = box(lon, lat, lon + side, lat + side)
        area = side * side * 111_320 * 0.916 * 110_574
        selects.append(
            f"SELECT '{gers(number)}' AS id, '{kind}' AS \"class\", {height}::DOUBLE AS render_height, "
            f"{area}::DOUBLE AS area_m2, {inside} AS no_municipio, "
            f"ST_GeomFromWKB(from_hex('{shape.wkb_hex}')) AS geometry"
        )
    duckdb.connect().execute(
        f"COPY ({' UNION ALL '.join(selects)}) TO {source.quoted(path)} (FORMAT parquet)"
    )
    write_json(
        path.with_suffix(".json"),
        {"fingerprint": "p1", "release": "2026-11-18.0", "atribuicoes": ["© Overture (ODbL)"]},
    )


class PlanetilerTest(CacheTestCase):
    def test_jar_only_runs_with_the_pinned_checksum(self):
        with self.assertRaisesRegex(RuntimeError, "offline"):
            planetiler.ensure_jar(offline=True)
        response = mock.MagicMock()
        response.__enter__.return_value.iter_content.return_value = [b"jar"]
        self.patch(mock.patch.object(requests, "get", return_value=response))
        with self.assertRaisesRegex(RuntimeError, "SHA-256"):
            planetiler.ensure_jar(log=lambda _: None)
        self.assertEqual(list((self.folder / "cache").rglob("*.jar")), [])
        with mock.patch.object(planetiler, "SHA256", hashlib.sha256(b"jar").hexdigest()):
            jar = planetiler.ensure_jar(log=lambda _: None)
            self.assertEqual(planetiler.ensure_jar(offline=True), jar)

    def test_command_limits_memory_and_keeps_sources_in_the_cache(self):
        args = (self.folder / "p.jar", self.folder / "a.pmtiles", self.folder)
        command = planetiler.command(*args, ["--only-layers=building"], offline=False)
        self.assertIn("-Xmx3g", command)
        self.assertEqual(command[2:4], ["-jar", str(args[0])])
        self.assertIn("--download", command)
        sources = self.folder.resolve() / "cache" / "planetiler" / "sources"
        self.assertIn(f"--download-dir={sources}", command)
        own = planetiler.command(*args, [], profile=self.folder / "Base.java", offline=True)
        self.assertEqual(own[2:5], ["-cp", str(args[0]), str(self.folder / "Base.java")])
        self.assertNotIn("--download", own)


class SelectionTest(CacheTestCase):
    ROWS = {
        # número: (lon, dentro do próprio limite)
        CODE: {1: (-46.535, True), 2: (-46.515, False), 3: (-46.525, False), 4: (-46.550, False)},
        NEAR: {1: (-46.535, False), 2: (-46.515, True), 3: (-46.525, False), 5: (-46.500, False)},
    }

    def setUp(self):
        super().setUp()
        town(CODE, WEST_TOWN)
        town(NEAR, NEAR_TOWN)
        for code, rows in self.ROWS.items():
            write_buildings(
                code,
                [(n, lon, -23.655, 0.0001, "casa", 6.0, inside) for n, (lon, inside) in rows.items()],
            )

    def chosen(self, code, published):
        dest = self.folder / f"{code}.parquet"
        neighbors = selecao.neighbor_shapes(code, published, offline=True)
        counts = selecao.write_input(code, buildings.output_path(code), dest, neighbors)
        rows = duckdb.connect().execute(f"SELECT id FROM read_parquet({source.quoted(dest)})").fetchall()
        return counts, sorted(int(row[0][-12:], 16) for row in rows)

    def test_alone_the_package_keeps_its_whole_margin(self):
        self.assertEqual(self.chosen(CODE, [CODE])[1], [1, 2, 3, 4])

    def test_published_neighbors_never_repeat_a_building(self):
        counts, west = self.chosen(CODE, [CODE, NEAR])
        _, near = self.chosen(NEAR, [CODE, NEAR])
        # 2 é do vizinho; 3 fica na margem dos dois e vai para o de menor código.
        self.assertEqual((west, near), ([1, 3, 4], [2, 5]))
        self.assertEqual(counts, {"predios": 3, "noMunicipio": 1, "daMargem": 2, "deVizinhos": 1})

    def test_refuses_ids_that_cannot_become_stable_numbers(self):
        path = source.quoted(buildings.output_path(CODE))
        for expression, message in (("'casa-' || id", "hexadecimal"), (f"'{gers(7)}'", "repetem")):
            broken = self.folder / "quebrado.parquet"
            duckdb.connect().execute(
                f"COPY (SELECT * REPLACE ({expression} AS id) FROM read_parquet({path})) "
                f"TO {source.quoted(broken)} (FORMAT parquet)"
            )
            with self.assertRaisesRegex(RuntimeError, message):
                selecao.write_input(CODE, broken, self.folder / "saida.parquet", [])


def write_town_map(path, bbox, extra_points=(), extra_ways=()) -> None:
    ways = [
        ({"highway": "residential", "name": "Rua Um"}, [(-46.537, -23.655), (-46.531, -23.655)]),
        (
            {"highway": "primary", "name": "Avenida Dois", "bridge": "yes"},
            [(-46.537, -23.656), (-46.531, -23.656)],
        ),
        ({"highway": "footway", "footway": "sidewalk"}, [(-46.537, -23.6552), (-46.531, -23.6552)]),
        ({"railway": "rail"}, [(-46.537, -23.657), (-46.531, -23.657)]),
        ({"waterway": "river"}, [(-46.537, -23.6575), (-46.531, -23.6575)]),
        ({"natural": "water", "water": "reservoir"}, ring(-46.537, -23.654)),
        ({"leisure": "park", "name": "Parque"}, ring(-46.534, -23.654)),
        ({"landuse": "residential"}, ring(-46.531, -23.654)),
        *extra_ways,
    ]
    points = [
        ({"place": "suburb", "name": "Vila Exemplo"}, (-46.533, -23.6545)),
        ({"shop": "bakery", "name": "Padaria"}, (-46.533, -23.6546)),
        *extra_points,
    ]
    header = osmium.io.Header()
    header.add_box(osmium.osm.Box(*bbox))
    nodes, refs = [Node(id=i, location=p, tags=t) for i, (t, p) in enumerate(points, 1)], []
    for tags, line in ways:
        closed = line[0] == line[-1]
        ids = []
        for point in line[:-1] if closed else line:
            nodes.append(Node(id=len(nodes) + 1, location=point))
            ids.append(len(nodes))
        refs.append((tags, [*ids, ids[0]] if closed else ids))
    path.parent.mkdir(parents=True, exist_ok=True)
    with osmium.SimpleWriter(str(path), header=header, overwrite=True) as writer:
        for node in nodes:
            writer.add_node(node)
        for number, (tags, ids) in enumerate(refs, 1):
            writer.add_way(Way(id=number, nodes=ids, tags=tags))
    write_json(
        path.with_name(f"{path.name.split('.')[0]}.json"),
        {"fingerprint": "o1", "source": {"osmTimestamp": "2026-12-01T00:00:00Z"}},
    )


def ring(lon, lat, side=0.0015):
    return [(lon, lat), (lon + side, lat), (lon + side, lat + side), (lon, lat + side), (lon, lat)]


@unittest.skipUnless(CAN_RUN, f"sem Java ou sem o jar do Planetiler em {REAL_JAR}")
class ProfileTest(CacheTestCase):
    """Os três perfis de ponta a ponta, uma vez só (o Java leva alguns segundos)."""

    def test_builds_base_and_buildings_with_what_the_style_needs(self):
        self.patch(mock.patch.object(planetiler, "jar_path", return_value=REAL_JAR))
        town(CODE, WEST_TOWN)
        write_town_map(extract_path(CODE), ensure_municipality(CODE, offline=True)["bbox"])
        write_buildings(
            CODE,
            [
                # Duas casas geminadas e iguais, e um barraco menor que o limite do z14.
                (11, -46.5350, -23.6585, 0.0001, "casa", 6.0, True),
                (12, -46.5349, -23.6585, 0.0001, "casa", 6.0, True),
                (13, -46.5340, -23.6585, 0.00004, "outro", 3.04, True),
            ],
        )
        messages = []
        surroundings.build([CODE], offline=True, log=messages.append)
        done = build.build([CODE], ocean=False, offline=True, log=messages.append)
        self.assertEqual(done, [f"{CODE}-{kind}.pmtiles" for kind in ("base", "predios", "arvores")])

        x, y = tile_of(-46.535, -23.656, 14)
        base = read_tile(build.output_path(CODE, "base"), 14, x, y)
        self.assertEqual(
            set(base), {"roads", "rail", "water", "green", "landuse", "place_labels", "poi_labels"}
        )
        self.assertEqual([f["atributos"] for f in base["poi_labels"]], [{"class": "parque", "name": "Parque"}])
        trees = read_tile(build.output_path(CODE, "arvores"), 15, *tile_of(-46.534, -23.655, 15))["trees"]
        self.assertEqual({f["tipo"] for f in trees}, {1})
        self.assertEqual(set(trees[0]["atributos"]), {"especie", "porte"})
        self.assertEqual(len({f["id"] for f in trees}), len(trees))
        roads = {f["atributos"].get("name"): f["atributos"] for f in base["roads"]}
        self.assertEqual(set(roads), {"Rua Um", "Avenida Dois"})  # a calçada ficou de fora
        self.assertEqual(roads["Avenida Dois"], {"class": "primary", "bridge": True, "name": "Avenida Dois"})
        self.assertEqual([f["atributos"] for f in base["place_labels"]], [{"class": "suburb", "name": "Vila Exemplo"}])
        self.assertEqual(
            sorted((f["tipo"], f["atributos"]["class"]) for f in base["water"]),
            [(2, "river"), (3, "reservoir")],
        )

        far = read_tile(build.output_path(CODE, "predios"), 14, *tile_of(-46.535, -23.6584, 14))
        self.assertEqual(sorted(f["id"] for f in far["buildings"]), [11, 12])
        self.assertEqual(far["buildings"][0]["atributos"], {"class": "casa", "render_height": 6.0})
        close = {}
        for lon in (-46.5350, -46.5340):
            tile = read_tile(build.output_path(CODE, "predios"), 15, *tile_of(lon, -23.65848, 15))
            close.update({f["id"]: f["atributos"] for f in tile["buildings"]})
        self.assertEqual(sorted(close), [11, 12, 13])
        self.assertEqual(close[13], {"id": gers(13), "class": "outro", "render_height": 3})

        report = read_json(build.report_path(CODE))
        zooms = {k: sorted(map(int, report["arquivos"][k]["porZoom"])) for k in ("base", "predios")}
        self.assertEqual((zooms["base"][-1], zooms["predios"]), (14, [14, 15]))
        self.assertTrue(set(zooms["base"]) <= set(range(8, 15)))
        self.assertTrue(report["arquivos"]["predios"]["dentroDoOrcamento"])
        self.assertIn("© Overture (ODbL)", report["atribuicoes"])
        self.assertIn("| predios |", build.table([CODE]))
        self.assertEqual(build.build([CODE], ocean=False, offline=True, log=messages.append), [])


class BudgetTest(CacheTestCase):
    def test_a_single_heavy_tile_or_zoom_breaks_the_budget(self):
        def sizes(*zooms):
            return {"porZoom": {z: {"tiles": n, "mediaKB": mean, "maxKB": top} for z, n, mean, top in zooms}}

        self.assertTrue(build.budget(sizes((14, 1, 150, 500)))["dentroDoOrcamento"])
        self.assertFalse(build.budget(sizes((14, 9, 10, 501)))["dentroDoOrcamento"])
        heavy = build.budget(sizes((14, 99, 10, 20), (15, 1, 151, 151)))
        self.assertEqual((heavy["tileMedioKB"], heavy["dentroDoOrcamento"]), (11.4, False))

    def test_missing_inputs_say_which_step_to_run(self):
        town(CODE, WEST_TOWN)
        with self.assertRaisesRegex(RuntimeError, "osm/extract.sh"):
            build.build([CODE], offline=True, log=lambda _: None)

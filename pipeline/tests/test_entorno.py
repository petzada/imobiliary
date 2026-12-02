"""E04-05: pontos de interesse, ruas, bairros e árvores sobre um mapa sintético, sem rede."""

import json

import duckdb
import numpy as np
import shapely
from shapely.geometry import box

from entorno import arvores, build, leitura, regras, ruas
from ibge.municipios import ensure_municipality
from lib.cache import read_json
from osm.extract import extract_path
from predios import source
from tests.support import WEST_TOWN, CacheTestCase
from tests.test_vetor import CODE, NEAR, NEAR_TOWN, ring, town, write_buildings, write_town_map

EXTRA_POINTS = [
    ({"railway": "station", "name": "Estação Exemplo"}, (-46.5360, -23.6553)),
    # A mesma estação mapeada de outro jeito, a poucos metros.
    ({"public_transport": "station", "name": "Exemplo"}, (-46.5361, -23.6553)),
    ({"amenity": "school", "name": "  Escola   Um "}, (-46.5350, -23.6553)),
    ({"amenity": "school"}, (-46.5340, -23.6553)),  # sem nome
    ({"amenity": "pharmacy", "name": "Farmácia"}, (-46.5340, -23.6553)),
    # Na margem, dentro do município vizinho.
    ({"shop": "supermarket", "name": "Mercado do Vizinho"}, (-46.5150, -23.6553)),
    ({"natural": "tree"}, (-46.5345, -23.6553)),
]
EXTRA_WAYS = [
    ({"amenity": "hospital", "name": "Hospital Um"}, ring(-46.5365, -23.6590, 0.001)),
    ({"natural": "wood"}, ring(-46.5370, -23.6549, 0.001)),
    # Mata sem nenhuma rua por perto.
    ({"natural": "wood"}, ring(-46.5450, -23.6720, 0.001)),
]


def prepare(neighbor=False) -> None:
    town(CODE, WEST_TOWN)
    if neighbor:
        town(NEAR, NEAR_TOWN)
    bbox = ensure_municipality(CODE, offline=True)["bbox"]
    write_town_map(extract_path(CODE), bbox, EXTRA_POINTS, EXTRA_WAYS)
    # Um galpão por cima das calçadas das duas ruas.
    write_buildings(CODE, [(1, -46.5365, -23.65602, 0.001, "industrial", 10.0, True)])


class RulesTest(CacheTestCase):
    def test_categories_follow_the_tags(self):
        cases = [
            ({"railway": "station"}, "estacao"),
            ({"amenity": "bus_station"}, "estacao"),
            ({"amenity": "kindergarten"}, "escola"),
            ({"healthcare": "centre"}, "saude"),
            ({"amenity": "marketplace"}, "mercado"),
            ({"shop": "mall"}, "shopping"),
            ({"leisure": "park"}, "parque"),
            ({"leisure": "park", "access": "private"}, None),
            ({"amenity": "pharmacy"}, None),
            ({"shop": "convenience"}, None),
            ({"railway": "station", "disused": "yes"}, None),
        ]
        for tags, expected in cases:
            found = regras.category(tags)
            self.assertEqual(found and found[0], expected, tags)

    def test_long_ways_are_cut_at_crossings_and_by_length(self):
        # 590 m para leste com um cruzamento aos 100 m e outro logo depois (aos 130 m).
        step = 100 / (111_320 * 0.916)
        points = [(-46.54 + at * step, -23.65) for at in (0, 1, 1.3, 5.9)]
        road = {"id": 7, "nos": [1, 2, 3, 4], "pontos": points, "tags": {"highway": "residential", "name": "Rua Longa"}}
        pieces = ruas.split(road, {2, 3})
        self.assertEqual([suffix for suffix, _ in pieces], ["0.0", "1.0", "1.1"])
        lengths = [round(sum(ruas._lengths(line))) for _, line in pieces]
        self.assertEqual(lengths, [100, 245, 245])
        inside = lambda lon, lat: np.asarray(lon) < -46.54 + 2 * step
        kept = ruas.segments(CODE, [road], inside)
        self.assertEqual([s["id"] for s in kept], [f"osm-{CODE}-w7-0.0"])
        footway = {**road, "tags": {"highway": "footway", "name": "Passarela"}}
        self.assertEqual(ruas.segments(CODE, [footway], inside), [])


class SurroundingsTest(CacheTestCase):
    def setUp(self):
        super().setUp()
        self.messages = []

    def run_build(self, codes=(CODE,), **options):
        return build.build(list(codes), offline=True, log=self.messages.append, **options)

    def data(self):
        return json.loads(build.data_path(CODE).read_text(encoding="utf-8"))

    def trees(self):
        path = source.quoted(build.trees_path(CODE))
        return duckdb.connect().execute(
            f"SELECT id, especie, porte, ST_AsWKB(geometry) FROM read_parquet({path}) ORDER BY id"
        ).fetchall()

    def test_extracts_what_the_database_and_the_labels_need(self):
        prepare()
        self.assertEqual(self.run_build(), [CODE])
        data = self.data()
        self.assertEqual(
            sorted((p["categoria"], p["nome"]) for p in data["pois"]),
            [
                ("escola", "Escola Um"),
                ("estacao", "Estação Exemplo"),
                ("mercado", "Mercado do Vizinho"),
                ("parque", "Parque"),
                ("saude", "Hospital Um"),
            ],
        )
        self.assertEqual({s["nome"] for s in data["ruas"]}, {"Rua Um", "Avenida Dois"})
        self.assertEqual([b["nome"] for b in data["bairros"]], ["Vila Exemplo"])
        self.assertTrue(data["bairros"][0]["geom"].startswith("POINT"))
        labels = duckdb.connect().execute(
            f"SELECT class, name FROM read_parquet({source.quoted(build.pois_path(CODE))})"
        ).fetchall()
        self.assertEqual(len(labels), 5)
        self.assertEqual(read_json(build.report_path(CODE))["pois"]["escola"], 1)
        self.assertIn("| Cidade 3547809 | 1 | 0 | 1 | 1 | 1 | 1 |", build.table([CODE]))

    def test_published_neighbor_keeps_its_own_points(self):
        prepare(neighbor=True)
        self.run_build(neighbors=[NEAR])
        self.assertNotIn("Mercado do Vizinho", {p["nome"] for p in self.data()["pois"]})

    def test_trees_are_stable_and_stay_off_buildings_road_and_far_forest(self):
        prepare()
        self.run_build()
        first, version = self.trees(), self.data()["versoes"]
        self.assertEqual(self.run_build(), [])
        self.run_build(force=True)
        self.assertEqual((self.trees(), self.data()["versoes"]), (first, version))

        points = shapely.from_wkb([bytes(row[3]) for row in first])
        x, y = shapely.get_x(points), shapely.get_y(points)
        report = read_json(build.report_path(CODE))["arvores"]
        self.assertEqual(report["osm"], 1)
        self.assertGreater(report["area_verde"], 5)
        self.assertGreater(report["calcada"], 5)
        self.assertEqual(len({row[0] for row in first}), len(first))
        self.assertLessEqual({row[1] for row in first}, set(arvores.SPECIES))
        self.assertLessEqual({row[2] for row in first}, set(arvores.SIZES))
        house = box(-46.5365, -23.65602, -46.5355, -23.65502)
        self.assertFalse(shapely.contains_xy(house, x, y).any())
        self.assertFalse(((x > -46.546) & (y < -23.67)).any())  # mata longe de rua
        plane = arvores.Plane(-23.655)
        street = plane.shapes(shapely.LineString([(-46.537, -23.655), (-46.531, -23.655)]))
        near = shapely.distance(plane.points(x, y), street)
        mapped = np.isclose(x, -46.5345) & np.isclose(y, -23.6553)
        self.assertGreaterEqual(near[~mapped].min(), arvores.CLEARANCE_ROAD)

    def test_missing_inputs_say_which_step_to_run(self):
        town(CODE, WEST_TOWN)
        with self.assertRaisesRegex(RuntimeError, "osm/extract.sh"):
            self.run_build()

    def test_reading_keeps_only_named_places(self):
        prepare()
        found = leitura.read(extract_path(CODE))
        self.assertNotIn(None, {p["nome"] for p in found.pois})
        self.assertEqual(len(found.trees), 1)

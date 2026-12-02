"""E04-08: sem rede. A prova do perfil roda o Planetiler de verdade sobre um mapa sintético e precisa
do Java 21 e do jar no cache compartilhado; sem eles, só ela é pulada."""

import shutil
import subprocess
import unittest
from collections import namedtuple
from unittest import mock

from lib import planetiler
from lib.cache import cache_dir, read_json, write_json
from lib.mvt import read_tile
from lib.tiles import tile_of
from tests.support import CacheTestCase
from tests.test_vetor import CAN_RUN, REAL_JAR, ring, write_town_map
from vetor import brasil

BBOX = (-48.0, -24.5, -45.0, -23.0)
HERE = (-46.533, -23.655)


def write_extract() -> None:
    """Um "extrato Brasil" minúsculo, como o `osm.brazil` deixa no cache."""
    path = cache_dir() / "geofabrik" / "brazil-latest.osm.pbf"
    write_town_map(
        path,
        BBOX,
        extra_points=[({"place": "city", "name": "Cidade Grande", "population": "700.000"}, HERE)],
        extra_ways=[
            ({"highway": "motorway", "name": "Rodovia Longa"}, [(-47.5, -23.66), (-45.5, -23.66)]),
            ({"natural": "wood"}, ring(-46.54, -23.65, 0.01)),
            ({"building": "yes"}, ring(-46.536, -23.653, 0.0005)),
        ],
    )
    meta = {"url": "https://exemplo/brazil.osm.pbf", "md5": "a1", "month": "2026-12"}
    write_json(
        path.with_name("brazil-latest.json"),
        {**meta, "bytes": path.stat().st_size, "osmTimestamp": "2026-12-01T00:00:00Z"},
    )


class BrazilBuildTest(CacheTestCase):
    def test_refuses_to_start_without_the_sea_in_cache_or_enough_disk(self):
        write_extract()
        with self.assertRaisesRegex(RuntimeError, "polígonos de mar"):
            brasil.build(offline=True, log=lambda _: None)
        usage = namedtuple("Usage", "total used free")(100e9, 99e9, 1e9)
        run = self.patch(mock.patch.object(planetiler, "run"))
        self.patch(mock.patch.object(shutil, "disk_usage", return_value=usage))
        with self.assertRaisesRegex(RuntimeError, "1 GB livres"):
            brasil.build(ocean=False, offline=True, log=lambda _: None)
        run.assert_not_called()

    def test_java_can_run_below_normal_priority(self):
        jar = self.patch(mock.patch.object(planetiler, "ensure_jar"))
        jar.return_value = self.folder / "p.jar"
        java = self.patch(mock.patch.object(subprocess, "run"))
        java.side_effect = lambda args, **_: (self.folder / "feito").write_text(str(args))
        output = self.folder / "a.pmtiles"
        with self.assertRaises(FileNotFoundError):  # o Java falso não grava a saída
            planetiler.run(output, [], offline=True, low_priority=True)
        self.assertTrue({"creationflags", "preexec_fn"} & set(java.call_args.kwargs))


@unittest.skipUnless(CAN_RUN, f"sem Java ou sem o jar do Planetiler em {REAL_JAR}")
class BrazilProfileTest(CacheTestCase):
    def test_builds_only_roads_water_green_and_labels_by_zoom(self):
        self.patch(mock.patch.object(planetiler, "jar_path", return_value=REAL_JAR))
        write_extract()
        report = brasil.build(ocean=False, offline=True, log=lambda _: None)

        def tile(z):
            return read_tile(brasil.output_path(), z, *tile_of(*HERE, z))

        def roads(z):
            return {f["atributos"]["class"] for f in tile(z).get("roads", [])}

        self.assertEqual(set(tile(14)), {"roads", "water", "green", "place_labels"})
        # Hierarquia: a rodovia aparece de longe; a rua residencial, só de perto.
        self.assertEqual(roads(5), {"motorway"})
        self.assertNotIn("residential", roads(11))
        self.assertTrue({"motorway", "primary", "residential"} <= roads(12))
        near = {f["atributos"].get("name"): f["atributos"] for f in tile(14)["roads"]}
        self.assertEqual(near["Avenida Dois"], {"class": "primary", "bridge": True, "name": "Avenida Dois"})
        self.assertEqual({f["atributos"]["class"] for f in tile(14)["water"]}, {"river", "reservoir"})
        self.assertEqual({f["atributos"]["class"] for f in tile(14)["green"]}, {"park", "wood"})
        # Cidade de 700 mil: do z5 em diante; o bairro só de perto.
        names = lambda z: [f["atributos"]["name"] for f in tile(z).get("place_labels", [])]
        self.assertEqual((names(4), names(5)), ([], ["Cidade Grande"]))
        self.assertEqual(names(14), ["Cidade Grande", "Vila Exemplo"])

        # Sem mar, nada antes do z4; o teto é o z14.
        self.assertEqual((min(map(int, report["porZoom"])), max(map(int, report["porZoom"]))), (4, 14))
        self.assertTrue(report["dentroDoOrcamento"])
        self.assertEqual(report["dadosOsm"], "2026-12-01T00:00:00Z")
        self.assertIn("| 14 |", brasil.table(read_json(brasil.report_path())))
        self.assertIsNone(brasil.build(ocean=False, offline=True, log=lambda _: None))

"""E04-00: sem rede, sem Java e sem dados baixados."""

import hashlib
import struct
import warnings
from datetime import UTC, datetime
from unittest import mock

import numpy as np
import requests
from pmtiles.reader import MemorySource, Reader
from pmtiles.tile import TileType
from rasterio.errors import NotGeoreferencedWarning
from rasterio.io import MemoryFile

from lib import http
from m0 import build, planetiler, prove, terrain
from tests.support import WEST_TOWN, CacheTestCase

BBOX = list(WEST_TOWN.bounds)


def png(size=256, meters=760) -> bytes:
    """Tile Terrarium liso na altitude pedida."""
    value = meters + 32768
    bands = np.zeros((3, size, size), dtype="uint8")
    bands[0], bands[1] = value // 256, value % 256
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", NotGeoreferencedWarning)
        with MemoryFile() as memory:
            with memory.open(driver="PNG", width=size, height=size, count=3, dtype="uint8") as image:
                image.write(bands)
            return memory.read()


class TerrainTest(CacheTestCase):
    def test_tiles_cover_the_bbox_from_z8_to_z14(self):
        tiles = terrain.tiles_for(BBOX)
        self.assertEqual(terrain.tile_of(-46.533, -23.659, 14), (6074, 9300))
        self.assertEqual(sorted({z for z, _, _ in tiles}), list(range(8, 15)))
        for z in range(8, 15):
            for corner in ((BBOX[0], BBOX[1]), (BBOX[2], BBOX[3])):
                self.assertIn((z, *terrain.tile_of(*corner, z)), tiles)

    def test_packs_source_tiles_and_downloads_each_once(self):
        tile = png()
        get = self.patch(mock.patch.object(http, "get"))
        get.return_value.content = tile
        dest = self.folder / "dem.pmtiles"

        first = terrain.build(dest, BBOX, log=lambda _: None)
        again = terrain.build(dest, BBOX, offline=True, log=lambda _: None)

        self.assertEqual((first["baixados"], again["baixados"]), (first["tiles"], 0))
        self.assertEqual(get.call_count, first["tiles"])
        reader = Reader(MemorySource(dest.read_bytes()))
        header = reader.header()
        self.assertEqual((header["min_zoom"], header["max_zoom"]), (8, 14))
        self.assertEqual(header["tile_type"], TileType.PNG)
        self.assertEqual(reader.get(14, *terrain.tile_of(BBOX[0], BBOX[1], 14)), tile)
        self.assertEqual(reader.metadata()["encoding"], "terrarium")
        self.assertTrue(np.all(prove.elevations(tile) == 760))
        at_z14 = sum(z == 14 for z, _, _ in terrain.tiles_for(BBOX))
        self.assertEqual(build.measure(dest)["porZoom"][14]["tiles"], at_z14)

    def test_refuses_what_is_not_a_terrain_tile(self):
        get = self.patch(mock.patch.object(http, "get"))
        for content in (b"<Error/>", png(size=8)):
            get.return_value.content = content
            with self.assertRaisesRegex(RuntimeError, "não é um tile PNG"):
                terrain.fetch((14, 1, 2))
        with self.assertRaisesRegex(RuntimeError, "offline"):
            terrain.fetch((14, 1, 2), offline=True)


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
        args = (self.folder / "p.jar", self.folder / "a.osm.pbf", self.folder / "a.pmtiles", self.folder)
        command = planetiler.command(*args, ["--only-layers=building"], offline=False)
        self.assertIn("-Xmx3g", command)
        self.assertIn("--download", command)
        sources = self.folder.resolve() / "cache" / "planetiler" / "sources"
        self.assertIn(f"--download-dir={sources}", command)
        self.assertNotIn("--download", planetiler.command(*args, [], offline=True))


class ManifestTest(CacheTestCase):
    def test_names_are_versioned_and_follow_the_contract(self):
        town = {"codigoIbge": "3547809", "nome": "Santo André", "uf": "SP", "bbox": BBOX}
        version = build.version_for("2026-12-01T20:58:13Z")
        data = build.manifest(town, version, datetime(2026, 12, 2, tzinfo=UTC))

        self.assertEqual(version, "2026-12-m0")
        self.assertEqual(set(data), {"geradoEm", "atribuicoes", "base", "municipios"})
        self.assertIsNone(data["base"])
        self.assertEqual(
            data["municipios"][0]["arquivos"],
            {
                "base": "3547809-base.2026-12-m0.pmtiles",
                "predios": "3547809-predios.2026-12-m0.pmtiles",
                "dem": "3547809-dem.2026-12-m0.pmtiles",
                "arvores": None,
            },
        )


class MvtTest(CacheTestCase):
    def test_reads_layer_names_features_and_attributes(self):
        def field(number, value: bytes) -> bytes:
            return struct.pack("BB", number << 3 | 2, len(value)) + value

        layer = field(1, b"building") + field(2, b"") + field(2, b"") + field(3, b"render_height")
        self.assertEqual(
            prove.mvt_layers(field(3, layer + b"\x28\x80\x20")),
            {"building": {"feicoes": 2, "atributos": ["render_height"]}},
        )

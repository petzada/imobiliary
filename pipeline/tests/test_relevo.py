"""E04-03: codificação, mosaico e o passo inteiro sobre células sintéticas do Copernicus."""

import shutil
import tempfile
from pathlib import Path
from unittest import mock

import numpy as np
import rasterio
from affine import Affine
from pmtiles.reader import MemorySource, Reader
from pmtiles.tile import TileType
from shapely.geometry import box

from ibge.municipios import MARGIN_METERS, save_municipality
from lib import http
from lib.cache import read_json
from lib.tiles import lonlat_bounds, tile_of, tiles_for
from relevo import build, copernicus, terrarium
from tests.support import WEST_TOWN, CacheTestCase

CODE = "3547809"
NEIGHBOUR = "3548807"
# Duas células vizinhas: a divisa passa em -46° e corta a rampa sem degrau.
CELLS = [(-47, -24), (-46, -24)]


def ramp(lon, lat):
    """Relevo plano inclinado: qualquer reamostragem correta o reproduz."""
    return 700 + 400 * (lon + 46.5) + 300 * (lat + 23.5)


def write_cell(path: Path, cell) -> None:
    lon = cell[0] + np.arange(copernicus.PIXELS) * copernicus.PIXEL
    lat = cell[1] + 1 - np.arange(copernicus.PIXELS) * copernicus.PIXEL
    data = ramp(lon[None, :], lat[:, None]).astype("float32")
    origin = (cell[0] - copernicus.PIXEL / 2, cell[1] + 1 + copernicus.PIXEL / 2)
    profile = {
        "driver": "GTiff",
        "width": copernicus.PIXELS,
        "height": copernicus.PIXELS,
        "count": 1,
        "dtype": "float32",
        "crs": "EPSG:4326",
        "transform": Affine(copernicus.PIXEL, 0, origin[0], 0, -copernicus.PIXEL, origin[1]),
        "tiled": True,
        "blockxsize": 512,
        "blockysize": 512,
        "compress": "deflate",
        "zlevel": 1,
    }
    with rasterio.open(path, "w", **profile) as image:
        image.write(data, 1)


class TerrariumTest(CacheTestCase):
    def test_lossless_webp_keeps_the_rounded_altitude(self):
        meters = np.random.default_rng(1).uniform(-30, 1200, (256, 256)).astype("float32")
        for step in (0.5, 0.0625):
            data = terrarium.encode(meters, step)
            self.assertEqual((data[:4], data[8:16]), (b"RIFF", b"WEBPVP8L"))  # VP8L = sem perdas
            decoded = terrarium.decode(data)
            self.assertLessEqual(np.abs(decoded - meters).max(), step / 2 + 1e-4)
            np.testing.assert_array_equal(decoded % step, 0)


class CopernicusTest(CacheTestCase):
    def test_cell_names_follow_the_south_west_corner(self):
        self.assertEqual(
            [copernicus.cell_name(c) for c in copernicus.cells_for((-46.6, -23.9, -46.3, -23.6))],
            ["Copernicus_DSM_COG_10_S24_00_W047_00_DEM"],
        )
        self.assertEqual(copernicus.cell_name((6, 0)), "Copernicus_DSM_COG_10_N00_00_E006_00_DEM")
        self.assertEqual(len(copernicus.cells_for((-47.1, -24.1, -46.9, -23.9))), 4)

    def test_cell_is_downloaded_once_and_checked_against_the_etag(self):
        head = self.patch(mock.patch.object(http, "head"))
        download = self.patch(mock.patch.object(http, "download"))
        download.side_effect = lambda url, dest, md5, log: (
            dest.parent.mkdir(parents=True, exist_ok=True),
            dest.write_bytes(b"x"),
        )
        head.return_value.headers = {"ETag": '"abc123"'}
        path = copernicus.ensure_cell(CELLS[0], log=lambda _: None)
        self.assertEqual(copernicus.ensure_cell(CELLS[0], offline=True), path)
        self.assertEqual(download.call_args.args[2], "abc123")
        self.assertEqual(download.call_count, 1)
        head.return_value.headers = {"ETag": '"abc123-6"'}
        with self.assertRaisesRegex(RuntimeError, "MD5"):
            copernicus.ensure_cell(CELLS[1], log=lambda _: None)
        with self.assertRaisesRegex(RuntimeError, "--offline"):
            copernicus.ensure_cell(CELLS[1], offline=True)

    def test_list_of_cells_comes_from_the_bucket(self):
        with self.assertRaisesRegex(RuntimeError, "--offline"):
            copernicus.published_cells(offline=True)
        get = self.patch(mock.patch.object(http, "get"))
        get.return_value.content = b"A_DEM\nB_DEM\n"
        self.assertEqual(copernicus.published_cells(), {"A_DEM", "B_DEM"})
        self.assertEqual(copernicus.published_cells(offline=True), {"A_DEM", "B_DEM"})


class BuildTest(CacheTestCase):
    @classmethod
    def setUpClass(cls):
        folder = tempfile.TemporaryDirectory()
        cls.addClassCleanup(folder.cleanup)
        cls.cells = Path(folder.name)
        for cell in CELLS:
            write_cell(cls.cells / f"{copernicus.cell_name(cell)}.tif", cell)

    def setUp(self):
        super().setUp()
        copernicus.folder().mkdir(parents=True)
        for file in self.cells.iterdir():
            shutil.copy(file, copernicus.folder() / file.name)
        names = "\n".join(copernicus.cell_name(cell) for cell in CELLS)
        (copernicus.folder() / "tileList.txt").write_text(names, encoding="utf-8")
        for code, area in ((CODE, WEST_TOWN), (NEIGHBOUR, box(-46.52, -23.66, -46.51, -23.65))):
            meta = {"codigoIbge": code, "nome": code, "uf": "SP", "marginMeters": MARGIN_METERS}
            save_municipality(meta, area)

    def run_build(self, codes=(CODE,), **options):
        return build.build(codes, offline=True, log=lambda _: None, **options)

    def reader(self, code=CODE):
        return Reader(MemorySource(build.output_path(code).read_bytes()))

    def test_packs_z8_to_z14_in_webp_with_attribution(self):
        self.assertEqual(self.run_build(), [CODE])
        bbox = read_json(build.output_path(CODE).with_suffix(".json"))["bbox"]
        reader = self.reader()
        header, metadata = reader.header(), reader.metadata()
        self.assertEqual((header["min_zoom"], header["max_zoom"]), (8, 14))
        self.assertEqual(header["tile_type"], TileType.WEBP)
        self.assertEqual(metadata["encoding"], "terrarium")
        self.assertIn("Copernicus WorldDEM-30", metadata["attribution"])
        for tile in tiles_for(bbox):
            self.assertIsNotNone(reader.get(*tile), tile)
        report = read_json(build.output_path(CODE).with_suffix(".json"))
        self.assertEqual(report["tiles"], len(tiles_for(bbox)))
        self.assertEqual(report["atribuicoes"], [copernicus.ATTRIBUTION])
        self.assertLess(report["tileMedioKB"], build.BUDGET_KB)

    def test_z14_follows_the_source_without_steps_between_tiles(self):
        self.run_build()
        reader = self.reader()
        x, y = tile_of(-46.535, -23.655, 14)
        left = terrarium.decode(reader.get(14, x, y))
        right = terrarium.decode(reader.get(14, x + 1, y))
        west, south, east, north = lonlat_bounds(14, x, y)
        pixel = (east - west) / 256
        lon = west + (np.arange(256) + 0.5) * pixel
        middle = ramp(lon, (south + north) / 2)
        self.assertLess(np.abs(left[128] - middle).max(), 0.2)
        # A passagem de um tile ao vizinho é um passo igual aos de dentro do tile.
        step = 400 * pixel
        np.testing.assert_allclose(right[:, 0] - left[:, -1], step, atol=2 * build.STEPS[14])
        self.assertLessEqual(np.abs(np.diff(left, axis=1)).max(), step + 2 * build.STEPS[14])

    def test_neighbouring_towns_get_identical_shared_tiles(self):
        self.run_build((CODE, NEIGHBOUR))
        first, second = self.reader(CODE), self.reader(NEIGHBOUR)
        for z in (8, 11, 14):
            tile = (z, *tile_of(-46.515, -23.655, z))
            self.assertIsNotNone(first.get(*tile))
            self.assertEqual(first.get(*tile), second.get(*tile), tile)

    def test_second_run_does_nothing(self):
        self.run_build()
        before = build.output_path(CODE).read_bytes()
        self.assertEqual(self.run_build(), [])
        self.assertEqual(self.run_build(force=True), [CODE])
        self.assertEqual(build.output_path(CODE).read_bytes(), before)

    def test_implausible_source_values_stop_the_build(self):
        mosaic = mock.Mock()
        tile = (14, *tile_of(-46.535, -23.655, 14))
        west, south, east, north = build.source_window(tile)
        size = int((east - west) / copernicus.PIXEL) + 2
        mosaic.window.return_value = (
            np.full((size, size), -32767, dtype="float32"),
            Affine(copernicus.PIXEL, 0, west, 0, -copernicus.PIXEL, north),
        )
        with self.assertRaisesRegex(RuntimeError, "implausível"):
            build.render(mosaic, tile)

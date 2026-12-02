import contextlib
import io

import osmium
from shapely.geometry import box

from ibge.municipios import MARGIN_METERS, save_municipality
from osm.cut import cut
from osm.extract import extract, extract_path, main
from tests.support import EAST_TOWN, WEST_TOWN, CacheTestCase, ids, write_map

WEST, EAST = "3547809", "3548708"


class CutTest(CacheTestCase):
    def test_keeps_complete_ways_and_multipolygons(self):
        source = write_map(self.folder / "mapa.osm.pbf")
        dest = self.folder / "recorte.osm.pbf"
        counts = cut(source, WEST_TOWN, dest)

        self.assertEqual(
            ids(dest),
            # via 10 completa (nó 3 fora); multipolígono 20 completo (via 13, nós 4 e 6);
            # rota 21 não puxa o nó 8; a relação 23 vem por conter a 21; 11, 14 e 22 ficam fora.
            {"n": [1, 2, 3, 4, 6], "w": [10, 12, 13], "r": [20, 21, 23]},
        )
        self.assertEqual(counts, {"nodes": 5, "ways": 3, "relations": 3})

    def test_header_keeps_bounds_and_timestamp(self):
        dest = self.folder / "recorte.osm.pbf"
        cut(write_map(self.folder / "mapa.osm.pbf"), WEST_TOWN, dest)
        reader = osmium.io.Reader(str(dest))
        header = reader.header()
        bounds = header.box()
        self.assertAlmostEqual(bounds.bottom_left.lon, WEST_TOWN.bounds[0])
        self.assertAlmostEqual(bounds.top_right.lat, WEST_TOWN.bounds[3])
        self.assertEqual(header.get("osmosis_replication_timestamp"), "2026-12-01T00:00:00Z")
        reader.close()


class ExtractTest(CacheTestCase):
    def setUp(self):
        super().setUp()
        for code, town in ((WEST, WEST_TOWN), (EAST, EAST_TOWN)):
            meta = {"codigoIbge": code, "nome": code, "uf": "SP", "marginMeters": MARGIN_METERS}
            save_municipality(meta, town)
        self.source = write_map(self.folder / "mapa.osm.pbf")

    def run_extract(self, codes=(WEST, EAST), **options):
        return extract(codes, source=self.source, offline=True, log=lambda _: None, **options)

    def test_batch_matches_single_extraction(self):
        self.run_extract()
        batch = {code: ids(extract_path(code)) for code in (WEST, EAST)}
        self.assertEqual(batch[EAST], {"n": [6, 7], "w": [14], "r": []})
        for code in (WEST, EAST):
            self.run_extract([code], force=True)
            self.assertEqual(ids(extract_path(code)), batch[code])
        self.assertEqual(list((self.folder / "cache" / "tmp").iterdir()), [])

    def test_is_idempotent(self):
        self.assertEqual(self.run_extract(), [WEST, EAST])
        before = extract_path(WEST).stat().st_mtime_ns
        self.assertEqual(self.run_extract(), [])
        self.assertEqual(extract_path(WEST).stat().st_mtime_ns, before)
        self.assertEqual(self.run_extract(force=True), [WEST, EAST])

    def test_redoes_what_is_missing_or_outdated(self):
        self.run_extract()
        extract_path(EAST).unlink()
        self.assertEqual(self.run_extract(), [EAST])
        write_map(self.source, extra_nodes={9: (-46.0, -23.0)})  # origem nova
        self.assertEqual(self.run_extract(), [WEST, EAST])

    def test_empty_result_is_an_error_and_leaves_nothing(self):
        meta = {"codigoIbge": "1100015", "nome": "x", "uf": "RO", "marginMeters": MARGIN_METERS}
        save_municipality(meta, box(-60, -10, -59.9, -9.9))
        with self.assertRaisesRegex(RuntimeError, "vazio"):
            self.run_extract(["1100015"])
        self.assertFalse(extract_path("1100015").exists())

    def test_command_line_rejects_bad_codes(self):
        for args in ([], ["../../etc"], ["123"]):
            with self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
                main(args)

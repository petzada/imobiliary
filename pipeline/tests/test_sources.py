import hashlib
from datetime import UTC, datetime
from unittest import mock

from pyproj import Geod
from shapely.geometry import Point, mapping

from ibge.municipios import buffer_meters, ensure_municipality, load_geometry
from lib import http
from lib.cache import atomic_path, cache_dir
from osm.brazil import ensure_brazil
from tests.support import WEST_TOWN, CacheTestCase, write_map

URL = "https://download.geofabrik.de/south-america/brazil/brazil-261201.osm.pbf"


class IbgeTest(CacheTestCase):
    def test_margin_is_two_real_kilometers(self):
        area = buffer_meters(WEST_TOWN, 2000)
        geod = Geod(ellps="GRS80")
        min_x, min_y, max_x, max_y = WEST_TOWN.bounds
        for edge, outer in (((max_x, -23.655), (area.bounds[2], -23.655)), ((-46.535, max_y), (-46.535, area.bounds[3]))):
            self.assertAlmostEqual(geod.inv(*edge, *outer)[2], 2000, delta=5)
        self.assertTrue(area.contains(Point(-46.5105, -23.655)))  # ~1,99 km a leste
        self.assertFalse(area.contains(Point(-46.5102, -23.655)))  # ~2,02 km a leste

    def test_boundary_is_downloaded_once(self):
        boundary = {"features": [{"geometry": mapping(WEST_TOWN)}]}
        place = {"nome": "Santo André", "regiao-imediata": {"regiao-intermediaria": {"UF": {"sigla": "SP"}}}}
        get = self.patch(mock.patch.object(http, "get"))
        get.return_value.json.side_effect = [boundary, place]

        first = ensure_municipality("3547809")
        again = ensure_municipality("3547809")

        self.assertEqual(get.call_count, 2)  # polígono e nome, só na primeira vez
        self.assertEqual(again, first)
        self.assertEqual((first["nome"], first["uf"]), ("Santo André", "SP"))
        self.assertTrue(load_geometry(first["boundary"]).equals(WEST_TOWN))
        self.assertTrue(load_geometry(first["area"]).contains(WEST_TOWN))


class BrazilTest(CacheTestCase):
    def setUp(self):
        super().setUp()
        self.patch(mock.patch.object(http, "resolve_url", return_value=URL))
        self.md5 = self.patch(mock.patch.object(http, "get"))
        self.md5.return_value.text = "aaa  brazil-261201.osm.pbf\n"
        self.download = self.patch(mock.patch.object(http, "download"))
        self.download.side_effect = lambda url, dest, md5, log: (
            dest.parent.mkdir(parents=True, exist_ok=True),
            write_map(dest),
        )

    def ensure(self, month, **options):
        return ensure_brazil(now=datetime(2026, month, 2, tzinfo=UTC), log=lambda _: None, **options)

    def test_downloads_once_per_month(self):
        _, meta = self.ensure(11)
        self.ensure(11)
        self.assertEqual(self.download.call_count, 1)
        self.assertEqual(meta["osmTimestamp"], "2026-12-01T00:00:00Z")

        self.ensure(12)  # mês novo, mesmo MD5: não baixa de novo
        self.assertEqual(self.download.call_count, 1)
        self.md5.return_value.text = "bbb  outro\n"
        self.ensure(12)  # já conferido neste mês
        self.assertEqual(self.download.call_count, 1)
        self.assertEqual(self.ensure(10)[1]["md5"], "bbb")
        self.assertEqual(self.download.call_count, 2)

    def test_offline_never_uses_the_network(self):
        with self.assertRaisesRegex(RuntimeError, "offline"):
            self.ensure(11, offline=True)
        self.ensure(11)
        self.md5.reset_mock()
        self.ensure(12, offline=True)
        self.md5.assert_not_called()


class DownloadTest(CacheTestCase):
    CONTENT = b"abcdefgh"

    def respond(self, status, body):
        response = mock.MagicMock(status_code=status)
        response.__enter__.return_value = response
        response.iter_content.return_value = [body]
        return self.patch(mock.patch.object(http.requests, "get", return_value=response))

    def test_resumes_partial_file(self):
        md5 = hashlib.md5(self.CONTENT).hexdigest()
        dest = cache_dir() / "arquivo"
        dest.parent.mkdir(parents=True)
        dest.with_name(f"arquivo.{md5[:12]}.part").write_bytes(self.CONTENT[:3])
        get = self.respond(206, self.CONTENT[3:])

        http.download("https://exemplo.invalid/a", dest, md5)

        self.assertEqual(dest.read_bytes(), self.CONTENT)
        self.assertEqual(get.call_args.kwargs["headers"]["Range"], "bytes=3-")

    def test_rejects_wrong_md5(self):
        self.respond(200, b"corrompido")
        dest = cache_dir() / "arquivo"
        with self.assertRaisesRegex(RuntimeError, "MD5"):
            http.download("https://exemplo.invalid/a", dest, "0" * 32)
        self.assertEqual(list(dest.parent.iterdir()), [])

    def test_atomic_write_keeps_old_file_on_error(self):
        dest = self.folder / "saida.osm.pbf"
        dest.write_text("antigo")
        with self.assertRaises(KeyError), atomic_path(dest) as tmp:
            tmp.write_text("novo pela metade")
            raise KeyError
        self.assertEqual(dest.read_text(), "antigo")
        self.assertEqual([p.name for p in self.folder.iterdir()], ["saida.osm.pbf"])

"""Extrato Brasil da Geofabrik, baixado no máximo uma vez por mês."""

import time
from datetime import UTC, datetime
from pathlib import Path

import osmium

from lib import http
from lib.cache import cache_dir, read_json, write_json

LATEST_URL = "https://download.geofabrik.de/south-america/brazil-latest.osm.pbf"


def ensure_brazil(*, offline: bool = False, force: bool = False, now=None, log=print):
    """Devolve `(caminho, metadados)` do extrato do mês corrente.

    `offline` aceita o arquivo em cache mesmo de um mês anterior, sem usar a rede.
    """
    path = cache_dir() / "geofabrik" / "brazil-latest.osm.pbf"
    meta_path = path.with_name("brazil-latest.json")
    meta = read_json(meta_path)
    month = (now or datetime.now(UTC)).strftime("%Y-%m")
    cached = meta is not None and path.exists() and path.stat().st_size == meta["bytes"]

    if cached and not force and (offline or meta["month"] == month):
        return path, meta
    if offline:
        raise RuntimeError(f"Sem extrato Brasil em cache ({path}); rode sem --offline.")

    started = time.monotonic()
    url = http.resolve_url(LATEST_URL)
    md5 = http.get(f"{url}.md5").text.split()[0]
    if cached and meta["md5"] == md5:  # mês novo, arquivo igual
        meta = {**meta, "month": month}
    else:
        log(f"baixando {url}")
        http.download(url, path, md5, log=log)
        meta = {
            "url": url,
            "md5": md5,
            "bytes": path.stat().st_size,
            "month": month,
            "osmTimestamp": replication_timestamp(path),
            "downloadedAt": datetime.now(UTC).isoformat(timespec="seconds"),
            "downloadSeconds": round(time.monotonic() - started, 1),
        }
        log(f"extrato Brasil: {meta['bytes'] / 1e9:.2f} GB em {meta['downloadSeconds']} s")
    write_json(meta_path, meta)
    return path, meta


def replication_timestamp(path: Path) -> str:
    reader = osmium.io.Reader(str(path), osmium.osm.NOTHING)
    try:
        return reader.header().get("osmosis_replication_timestamp", "")
    finally:
        reader.close()

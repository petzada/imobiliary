"""Relevo Terrarium da AWS Terrain Tiles (o mesmo dado aberto do protótipo) em PMTiles, z8–z14.

Os PNGs entram como vêm da fonte. O relevo definitivo (WebP, E04-03) é gerado por `relevo/`.
"""

import struct
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer

from lib import http
from lib.cache import atomic_path, cache_dir
from lib.tiles import TILE_PIXELS, ZOOMS, mercator, tile_of, tiles_for  # noqa: F401

URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
ATTRIBUTION = (
    "Relevo: Terrain Tiles (AWS Open Data); SRTM cortesia do U.S. Geological Survey"
)


def is_tile_png(data: bytes) -> bool:
    return (
        data[:8] == b"\x89PNG\r\n\x1a\n"
        and len(data) > 24
        and struct.unpack(">II", data[16:24]) == (TILE_PIXELS, TILE_PIXELS)
    )


def fetch(tile, *, offline: bool = False) -> tuple[bytes, bool]:
    """Bytes do tile e se foi baixado agora. Cada tile é baixado uma vez só."""
    z, x, y = tile
    path = cache_dir() / "terrarium" / str(z) / str(x) / f"{y}.png"
    if path.exists():
        data = path.read_bytes()
        if is_tile_png(data):
            return data, False
    if offline:
        raise RuntimeError(f"Sem o tile de relevo {z}/{x}/{y} em cache; rode sem --offline.")
    url = URL.format(z=z, x=x, y=y)
    for attempt in range(1, http.ATTEMPTS + 1):
        try:
            data = http.get(url).content
            break
        except requests.RequestException:
            if attempt == http.ATTEMPTS:
                raise
            time.sleep(2**attempt)
    if not is_tile_png(data):
        raise RuntimeError(f"Resposta não é um tile PNG de {TILE_PIXELS} px: {url}")
    with atomic_path(path) as tmp:
        tmp.write_bytes(data)
    return data, True


def build(dest: Path, bbox, *, offline: bool = False, log=print) -> dict:
    started = time.monotonic()
    tiles = tiles_for(bbox)
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda tile: fetch(tile, offline=offline), tiles))
    downloaded = sum(new for _, new in results)

    west, south, east, north = (round(value * 1e7) for value in bbox)
    header = {
        "tile_type": TileType.PNG,
        "tile_compression": Compression.NONE,
        "min_lon_e7": west,
        "min_lat_e7": south,
        "max_lon_e7": east,
        "max_lat_e7": north,
        "center_zoom": 12,
    }
    metadata = {"name": dest.stem, "attribution": ATTRIBUTION, "encoding": "terrarium"}
    with atomic_path(dest) as tmp:
        with tmp.open("wb") as file:
            writer = Writer(file)
            for tile, (data, _) in zip(tiles, results):
                writer.write_tile(zxy_to_tileid(*tile), data)
            writer.finalize(header, metadata)
    seconds = round(time.monotonic() - started, 1)
    log(f"relevo: {len(tiles)} tiles ({downloaded} baixados) em {seconds} s")
    return {"tiles": len(tiles), "baixados": downloaded, "segundos": seconds}

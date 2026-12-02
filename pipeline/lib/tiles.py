"""Grade Web Mercator (XYZ) e medição de arquivos PMTiles, usados pelos passos que geram tiles."""

import math
from pathlib import Path

from pmtiles.reader import MmapSource, all_tiles
from pmtiles.tile import zxy_to_tileid

HALF_WORLD = 20037508.342789244  # metade do mundo em metros (EPSG:3857)
ZOOMS = range(8, 15)
TILE_PIXELS = 256


def mercator(lon: float, lat: float, z: int) -> tuple[float, float]:
    """Posição na grade Web Mercator (XYZ): a parte inteira é o tile, o resto é o ponto nele."""
    n = 2**z
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return (lon + 180) / 360 * n, y


def tile_of(lon: float, lat: float, z: int) -> tuple[int, int]:
    x, y = mercator(lon, lat, z)
    return int(x), int(y)


def tiles_for(bbox, zooms=ZOOMS) -> list[tuple[int, int, int]]:
    """Todos os tiles que tocam o bbox [O, S, L, N], na ordem do PMTiles."""
    west, south, east, north = bbox
    found = []
    for z in zooms:
        min_x, min_y = tile_of(west, north, z)
        max_x, max_y = tile_of(east, south, z)
        found += [(z, x, y) for x in range(min_x, max_x + 1) for y in range(min_y, max_y + 1)]
    return sorted(found, key=lambda tile: zxy_to_tileid(*tile))


def mercator_bounds(z: int, x: int, y: int) -> tuple[float, float, float, float]:
    """Limites do tile em metros (EPSG:3857): [O, S, L, N]."""
    size = 2 * HALF_WORLD / 2**z
    west, north = -HALF_WORLD + x * size, HALF_WORLD - y * size
    return west, north - size, west + size, north


def lonlat_bounds(z: int, x: int, y: int) -> tuple[float, float, float, float]:
    """Limites do tile em graus: [O, S, L, N]."""

    def latitude(row: int) -> float:
        return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * row / 2**z))))

    return x / 2**z * 360 - 180, latitude(y + 1), (x + 1) / 2**z * 360 - 180, latitude(y)


def measure(path: Path) -> dict:
    """Tamanho do arquivo e dos tiles (como guardados, isto é, comprimidos) por zoom."""
    # Só os acumulados (tiles, bytes, maior) por zoom: a base do Brasil tem milhões de tiles.
    zooms: dict[int, tuple[int, int, int]] = {}
    with path.open("rb") as file:
        source = MmapSource(file)
        for (z, _, _), data in all_tiles(source):
            count, total, largest = zooms.get(z, (0, 0, 0))
            zooms[z] = (count + 1, total + len(data), max(largest, len(data)))
        source = None  # solta o mmap antes de fechar o arquivo
    return {
        "bytes": path.stat().st_size,
        "porZoom": {
            z: {
                "tiles": count,
                "mediaKB": round(total / count / 1000, 1),
                "maxKB": round(largest / 1000, 1),
            }
            for z, (count, total, largest) in sorted(zooms.items())
        },
    }

"""Relevo por município (E04-03). Uso: `pipeline/relevo/build.sh {ibge}... | --abc`.

Cada tile z8–z14 que toca a área (limite + 2 km) sai inteiro, calculado só da fonte e da posição
dele: o mesmo tile é igual nos pacotes de municípios vizinhos.
"""

import argparse
import hashlib
import time
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import rasterio
from affine import Affine
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer
from rasterio.warp import Resampling, reproject

from ibge.municipios import ABC, ensure_municipality, validate_code
from lib.cache import atomic_path, cache_dir, read_json, write_json
from lib.tiles import TILE_PIXELS, ZOOMS, lonlat_bounds, measure, mercator_bounds, tiles_for
from relevo import copernicus, terrarium

# Aumente quando o cálculo mudar: todos os municípios são refeitos.
VERSION = 1
# Arredondamento da altitude por zoom, em metros: o menor que mantém o tile médio no orçamento.
# No z14 (pixel de ~9 m), 1/16 m muda a inclinação em menos de 0,5°.
STEPS = {8: 1.0, 9: 1.0, 10: 0.5, 11: 0.25, 12: 0.125, 13: 0.0625, 14: 0.0625}
AVERAGE_UP_TO = 11  # pixel do tile maior que o da fonte (~30 m): média; acima, spline cúbica
KERNEL_PIXELS = 4  # folga em volta do tile, em pixels do maior dos dois lados
PLAUSIBLE_METERS = (-500.0, 9000.0)
BUDGET_KB = 60  # tile de relevo médio (PRD §9.7)
GDAL_CACHE_MB = 512


def output_path(code: str) -> Path:
    """PMTiles de um município (o E04-06 acrescenta a versão); o relatório fica no `.json`."""
    return cache_dir() / "relevo" / f"{validate_code(code)}-dem.pmtiles"


def source_window(tile) -> tuple[float, float, float, float]:
    """Bbox em graus que o cálculo do tile lê: o tile mais a folga da reamostragem."""
    west, south, east, north = lonlat_bounds(*tile)
    pad_x = KERNEL_PIXELS * max((east - west) / TILE_PIXELS, copernicus.PIXEL)
    pad_y = KERNEL_PIXELS * max((north - south) / TILE_PIXELS, copernicus.PIXEL)
    return west - pad_x, south - pad_y, east + pad_x, north + pad_y


def render(mosaic, tile) -> np.ndarray:
    """Altitudes do tile em EPSG:3857 (o mesmo `warp` do GDAL que o `gdalwarp` usa)."""
    data, transform = mosaic.window(source_window(tile))
    west, south, east, north = mercator_bounds(*tile)
    size = (east - west) / TILE_PIXELS
    meters = np.zeros((TILE_PIXELS, TILE_PIXELS), dtype="float32")
    lon_west, lat_south, lon_east, lat_north = lonlat_bounds(*tile)
    reproject(
        source=data,
        destination=meters,
        src_transform=transform,
        src_crs="EPSG:4326",
        dst_transform=Affine(size, 0, west, 0, -size, north),
        dst_crs="EPSG:3857",
        resampling=Resampling.average if tile[0] <= AVERAGE_UP_TO else Resampling.cubic_spline,
        tolerance=0,
        # Escala fixa pelo tile (o GDAL a estimaria pela janela lida, que muda com a folga).
        XSCALE=TILE_PIXELS * copernicus.PIXEL / (lon_east - lon_west),
        YSCALE=TILE_PIXELS * copernicus.PIXEL / (lat_north - lat_south),
    )
    low, high = float(meters.min()), float(meters.max())
    if not (PLAUSIBLE_METERS[0] <= low <= high <= PLAUSIBLE_METERS[1]):
        raise RuntimeError(f"Altitude implausível no tile {tile}: de {low:.0f} a {high:.0f} m")
    return meters


def _write(dest: Path, tiles, mosaic, bbox) -> dict:
    west, south, east, north = (round(value * 1e7) for value in bbox)
    header = {
        "tile_type": TileType.WEBP,
        "tile_compression": Compression.NONE,
        "min_lon_e7": west,
        "min_lat_e7": south,
        "max_lon_e7": east,
        "max_lat_e7": north,
        "center_zoom": 12,
    }
    metadata = {
        "name": dest.stem,
        "attribution": copernicus.ATTRIBUTION,
        "aviso": copernicus.NOTICE,
        "encoding": "terrarium",
        "tileSize": TILE_PIXELS,
        "fonte": copernicus.NAME,
        "datumVertical": copernicus.VERTICAL_DATUM,
        "arredondamentoMetros": {str(z): step for z, step in STEPS.items()},
    }
    low, high = float("inf"), float("-inf")
    with atomic_path(dest) as tmp:
        with tmp.open("wb") as file:
            writer = Writer(file)
            for tile in tiles:
                meters = render(mosaic, tile)
                if tile[0] == ZOOMS[-1]:
                    low, high = min(low, float(meters.min())), max(high, float(meters.max()))
                writer.write_tile(zxy_to_tileid(*tile), terrarium.encode(meters, STEPS[tile[0]]))
            writer.finalize(header, metadata)
    return {"min": round(low, 1), "max": round(high, 1)}


def _fingerprint(bbox) -> str:
    key = f"{VERSION}:{copernicus.ID}:{sorted(STEPS.items())}:{list(bbox)}"
    return hashlib.sha256(key.encode()).hexdigest()


def _is_current(code: str, fingerprint: str) -> bool:
    dest = output_path(code)
    meta = read_json(dest.with_suffix(".json"))
    return (
        meta is not None
        and meta["fingerprint"] == fingerprint
        and dest.exists()
        and dest.stat().st_size == meta["bytes"]
    )


def build(codes, *, offline=False, force=False, log=print) -> list[str]:
    """Gera os municípios pedidos e devolve os códigos que precisaram ser refeitos."""
    codes = list(dict.fromkeys(validate_code(code) for code in codes))
    pending = []
    for code in codes:
        town = ensure_municipality(code, offline=offline)
        fingerprint = _fingerprint(town["bbox"])
        if not force and _is_current(code, fingerprint):
            log(f"{code} {town['nome']}: já atualizado")
        else:
            pending.append((town, fingerprint))
    if not pending:
        return []

    published = copernicus.published_cells(offline=offline)
    with rasterio.Env(GDAL_CACHEMAX=GDAL_CACHE_MB), copernicus.Mosaic(published) as mosaic:
        for town, fingerprint in pending:
            code = town["codigoIbge"]
            started = time.monotonic()
            tiles = tiles_for(town["bbox"])
            cells = sorted(
                {cell for tile in tiles for cell in copernicus.cells_for(source_window(tile))}
            )
            cells = [cell for cell in cells if copernicus.cell_name(cell) in published]
            if not cells:
                raise RuntimeError(f"{code}: a fonte não tem relevo para a área.")
            for cell in cells:
                copernicus.ensure_cell(cell, offline=offline, log=log)
            downloaded = round(time.monotonic() - started, 1)
            dest = output_path(code)
            elevation = _write(dest, tiles, mosaic, town["bbox"])
            sizes = measure(dest)
            total = sum(z["tiles"] for z in sizes["porZoom"].values())
            mean = sum(z["tiles"] * z["mediaKB"] for z in sizes["porZoom"].values()) / total
            report = {
                "codigoIbge": code,
                "nome": town["nome"],
                "uf": town["uf"],
                "bbox": town["bbox"],
                "fonte": {
                    "id": copernicus.ID,
                    "nome": copernicus.NAME,
                    "licenca": copernicus.LICENSE_URL,
                    "datumVertical": copernicus.VERTICAL_DATUM,
                    "celulas": [copernicus.cell_name(cell) for cell in cells],
                },
                "atribuicoes": [copernicus.ATTRIBUTION],
                "aviso": copernicus.NOTICE,
                "tiles": total,
                "tileMedioKB": round(mean, 1),
                **sizes,
                "altitudeMetrosZ14": elevation,
                "segundosDownload": downloaded,
                "segundos": round(time.monotonic() - started, 1),
                "geradoEm": datetime.now(UTC).isoformat(timespec="seconds"),
                "fingerprint": fingerprint,
            }
            write_json(dest.with_suffix(".json"), report)
            log(
                f"{code} {town['nome']}: {total} tiles, {report['bytes'] / 1e6:.1f} MB, "
                f"médio {report['tileMedioKB']} KB, z14 de {elevation['min']} a {elevation['max']} m "
                f"em {report['segundos']} s"
            )
            if report["tileMedioKB"] > BUDGET_KB:
                log(f"{code}: ATENÇÃO, tile médio acima de {BUDGET_KB} KB")
    return [town["codigoIbge"] for town, _ in pending]


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(prog="build.sh", description="Relevo Terrarium por município.")
    parser.add_argument("codes", nargs="*", metavar="ibge", help="códigos IBGE de 7 dígitos")
    parser.add_argument("--abc", action="store_true", help="os 7 municípios do ABC")
    parser.add_argument("--offline", action="store_true", help="usa só o que está no cache")
    parser.add_argument("--force", action="store_true", help="refaz mesmo se estiver atualizado")
    args = parser.parse_args(argv)
    codes = list(dict.fromkeys([*args.codes, *(ABC if args.abc else ())]))
    if not codes:
        parser.error("informe ao menos um código IBGE ou --abc")
    try:
        for code in codes:
            validate_code(code)
    except ValueError as error:
        parser.error(str(error))

    started = time.monotonic()
    build(codes, offline=args.offline, force=args.force)
    print(f"concluído em {time.monotonic() - started:.0f} s; saída em {cache_dir() / 'relevo'}")


if __name__ == "__main__":
    main()

"""Copernicus DEM GLO-30 no AWS Open Data (anônimo): a reserva da D26.

O ANADEM não foi usado porque a licença não se confirma na página oficial da UFRGS (tarefa P7).
A fonte é um modelo de superfície (inclui prédios e copas), em células de 1° com 3.600 pixels de
lado; células só de mar não existem e valem altitude zero.
"""

import math
from pathlib import Path

import numpy as np
import rasterio
from affine import Affine
from rasterio.windows import Window

from lib import http
from lib.cache import atomic_path, cache_dir

ID = "copernicus-glo30"
NAME = "Copernicus DEM GLO-30 (AWS Open Data)"
BASE_URL = "https://copernicus-dem-30m.s3.amazonaws.com"
LICENSE_URL = (
    "https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/"
    "License-COPDEM-30.pdf"
)
# Textos exigidos pela licença para dado adaptado (art. 6, b e c).
ATTRIBUTION = (
    "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space "
    "GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved"
)
NOTICE = (
    "The organisations in charge of the Copernicus programme by law or by delegation do not incur "
    "any liability for any use of the Copernicus WorldDEM-30"
)
VERTICAL_DATUM = "EGM2008"
PIXELS = 3600  # por grau; vale até 50° de latitude (todo o Brasil)
PIXEL = 1 / PIXELS

Cell = tuple[int, int]  # canto sudoeste: (longitude, latitude) inteiras


def cell_name(cell: Cell) -> str:
    lon, lat = cell
    north_south, east_west = "N" if lat >= 0 else "S", "E" if lon >= 0 else "W"
    return f"Copernicus_DSM_COG_10_{north_south}{abs(lat):02d}_00_{east_west}{abs(lon):03d}_00_DEM"


def folder() -> Path:
    return cache_dir() / "copernicus"


def cell_path(cell: Cell) -> Path:
    return folder() / f"{cell_name(cell)}.tif"


def _grid(west, south, east, north) -> tuple[int, int, int, int]:
    """Colunas e linhas da grade global (pixel centrado no ponto) que cobrem o bbox em graus."""
    left, top = -180 - PIXEL / 2, 90 + PIXEL / 2
    return (
        math.floor((west - left) * PIXELS),
        math.floor((top - north) * PIXELS),
        math.ceil((east - left) * PIXELS),
        math.ceil((top - south) * PIXELS),
    )


def cells_for(bbox) -> list[Cell]:
    column, row, column_end, row_end = _grid(*bbox)
    return [
        (x - 180, 89 - y)
        for x in range(column // PIXELS, (column_end - 1) // PIXELS + 1)
        for y in range(row // PIXELS, (row_end - 1) // PIXELS + 1)
    ]


def published_cells(*, offline: bool = False) -> set[str]:
    """Nomes das células que existem, pela lista oficial do bucket."""
    path = folder() / "tileList.txt"
    if not path.exists():
        if offline:
            raise RuntimeError("Sem a lista de células do Copernicus em cache; rode sem --offline.")
        content = http.get(f"{BASE_URL}/tileList.txt").content
        with atomic_path(path) as tmp:
            tmp.write_bytes(content)
    return set(path.read_text(encoding="utf-8").split())


def ensure_cell(cell: Cell, *, offline: bool = False, log=print) -> Path:
    """Baixa a célula uma vez só, conferindo o MD5 que o S3 publica no ETag."""
    path = cell_path(cell)
    if path.exists():
        return path
    if offline:
        raise RuntimeError(f"Sem a célula {cell_name(cell)} em cache; rode sem --offline.")
    url = f"{BASE_URL}/{cell_name(cell)}/{cell_name(cell)}.tif"
    etag = http.head(url).headers["ETag"].strip('"')
    if "-" in etag:  # envio em partes: o ETag deixa de ser o MD5
        raise RuntimeError(f"O S3 não publica o MD5 de {url}; nada foi baixado.")
    log(f"baixando {cell_name(cell)}")
    http.download(url, path, etag, log=log)
    return path


class Mosaic:
    """Leitura por janela sobre as células vizinhas, como se fossem um arquivo só."""

    def __init__(self, published: set[str]):
        self.published = published
        self._open: dict[Cell, rasterio.DatasetReader] = {}

    def __enter__(self):
        return self

    def __exit__(self, *error):
        for dataset in self._open.values():
            dataset.close()

    def _dataset(self, cell: Cell):
        if cell not in self._open:
            dataset = rasterio.open(cell_path(cell))
            expected = (cell[0] - PIXEL / 2, cell[1] + 1 + PIXEL / 2)
            origin = (dataset.transform.c, dataset.transform.f)
            if dataset.shape != (PIXELS, PIXELS) or not np.allclose(origin, expected, atol=PIXEL / 100):
                dataset.close()
                raise RuntimeError(f"Célula {cell_name(cell)} fora da grade esperada")
            self._open[cell] = dataset
        return self._open[cell]

    def window(self, bbox) -> tuple[np.ndarray, Affine]:
        """Altitudes em metros (EPSG:4326) cobrindo o bbox [O, S, L, N] e a transformação."""
        column, row, column_end, row_end = _grid(*bbox)
        data = np.zeros((row_end - row, column_end - column), dtype="float32")
        for cell in cells_for(bbox):
            if cell_name(cell) not in self.published:
                continue  # mar
            first_column, first_row = (cell[0] + 180) * PIXELS, (89 - cell[1]) * PIXELS
            left, right = max(column, first_column), min(column_end, first_column + PIXELS)
            top, bottom = max(row, first_row), min(row_end, first_row + PIXELS)
            if left >= right or top >= bottom:
                continue
            part = Window(left - first_column, top - first_row, right - left, bottom - top)
            data[top - row : bottom - row, left - column : right - column] = self._dataset(cell).read(
                1, window=part
            )
        transform = Affine(PIXEL, 0, -180 - PIXEL / 2 + column * PIXEL, 0, -PIXEL, 90 + PIXEL / 2 - row * PIXEL)
        return data, transform

"""Polígonos municipais oficiais do IBGE e a área de recorte (limite + margem).

Os passos seguintes leem daqui: `ensure_municipality(codigo)` devolve o registro com os
caminhos do limite oficial e da área com margem, e `load_geometry(caminho)` abre cada um.
"""

import json
import re
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import shapely
from pyproj import Transformer
from shapely.geometry import mapping, shape
from shapely.geometry.base import BaseGeometry

from lib import http
from lib.cache import cache_dir, read_json, write_json

MARGIN_METERS = 2000  # PRD §9.1
BOUNDARY_URL = (
    "https://servicodados.ibge.gov.br/api/v3/malhas/municipios/{code}"
    "?formato=application/vnd.geo%2Bjson&qualidade=maxima"
)
NAME_URL = "https://servicodados.ibge.gov.br/api/v1/localidades/municipios/{code}"

# Área inicial (PRD §9.1).
ABC = ("3547809", "3548708", "3548807", "3513801", "3529401", "3543303", "3544103")


def validate_code(code: str) -> str:
    # O código vira nome de arquivo e parte de URL: só os 7 dígitos do IBGE passam.
    if not re.fullmatch(r"[1-5]\d{6}", code):
        raise ValueError(f"Código IBGE de município inválido: {code!r} (7 dígitos)")
    return code


def buffer_meters(geometry: BaseGeometry, meters: float) -> BaseGeometry:
    """Margem em metros reais: projeta em azimutal equidistante centrada no próprio polígono."""
    center = geometry.centroid
    local = f"+proj=aeqd +lat_0={center.y} +lon_0={center.x} +ellps=GRS80 +units=m"
    to_local = Transformer.from_crs("EPSG:4674", local, always_xy=True)

    def project(direction):
        return lambda xy: np.column_stack(to_local.transform(xy[:, 0], xy[:, 1], direction=direction))

    buffered = shapely.transform(geometry, project("FORWARD")).buffer(meters)
    return shapely.transform(buffered, project("INVERSE"))


def load_geometry(path: Path) -> BaseGeometry:
    return shape(json.loads(path.read_text(encoding="utf-8"))["geometry"])


def paths(code: str) -> dict[str, Path]:
    base = cache_dir() / "ibge"
    return {
        "boundary": base / f"{code}.geojson",
        "area": base / f"{code}.margem-2km.geojson",
        "meta": base / f"{code}.json",
    }


def ensure_municipality(code: str, *, offline: bool = False, force: bool = False) -> dict:
    """Garante limite oficial e área com margem no cache. O limite só é baixado uma vez."""
    files = paths(validate_code(code))
    meta = read_json(files["meta"])
    if meta and not force and files["boundary"].exists() and files["area"].exists():
        if meta["marginMeters"] == MARGIN_METERS:
            return {**meta, **files}
    if offline:
        raise RuntimeError(f"Sem polígono do município {code} em cache; rode sem --offline.")

    url = BOUNDARY_URL.format(code=code)
    collection = http.get(url).json()
    features = collection.get("features") or []
    if len(features) != 1:
        raise RuntimeError(f"IBGE não devolveu o polígono do município {code}")
    boundary = shapely.make_valid(shape(features[0]["geometry"]))
    place = http.get(NAME_URL.format(code=code)).json()
    meta = {
        "codigoIbge": code,
        "nome": place["nome"],
        "uf": place["regiao-imediata"]["regiao-intermediaria"]["UF"]["sigla"],
        "marginMeters": MARGIN_METERS,
        "source": url,
        "downloadedAt": datetime.now(UTC).isoformat(timespec="seconds"),
    }
    save_municipality(meta, boundary)
    return {**read_json(files["meta"]), **files}


def save_municipality(meta: dict, boundary: BaseGeometry) -> None:
    files = paths(meta["codigoIbge"])
    area = buffer_meters(boundary, meta["marginMeters"])
    for key, geometry in (("boundary", boundary), ("area", area)):
        write_json(files[key], {"type": "Feature", "properties": meta, "geometry": mapping(geometry)})
    write_json(files["meta"], {**meta, "bbox": list(area.bounds)})

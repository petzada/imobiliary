"""Quais prédios entram no pacote de um município, sem repetir prédio entre pacotes vizinhos.

O GeoParquet do E04-02 cobre o limite + 2 km. Ficam no pacote:
- os prédios de dentro do limite (`no_municipio`);
- os da margem que não estão dentro de nenhum vizinho publicado. Onde as margens de dois pacotes se
  sobrepõem (fora de todos eles), o prédio fica só no de menor código IBGE.
"""

from pathlib import Path

import numpy as np
import shapely

from ibge.municipios import ensure_municipality, load_geometry
from lib.cache import atomic_path
from predios import source

# Os 13 últimos dígitos do ID GERS viram o id numérico da feição (ver `perfil/Predios.java`).
ID_DIGITS = 13


def neighbor_shapes(code: str, published, *, offline: bool = False) -> list[tuple[str, object, object]]:
    """(código, limite, área com margem) dos outros municípios publicados, em ordem de código."""
    shapes = []
    for other in sorted(set(published) - {code}):
        town = ensure_municipality(other, offline=offline)
        shapes.append((other, load_geometry(town["boundary"]), load_geometry(town["area"])))
    return shapes


def owned_elsewhere(code: str, x: np.ndarray, y: np.ndarray, neighbors) -> np.ndarray:
    """Para pontos da margem de `code`: quais pertencem ao pacote de um vizinho."""
    elsewhere = np.zeros(len(x), dtype=bool)
    for other, boundary, area in neighbors:
        shapely.prepare(boundary)
        elsewhere |= shapely.contains_xy(boundary, x, y)
        if other < code:
            shapely.prepare(area)
            elsewhere |= shapely.contains_xy(area, x, y)
    return elsewhere


def _check_ids(con, table: str) -> None:
    invalid, total, distinct = con.execute(
        f"SELECT count(*) FILTER (WHERE NOT regexp_full_match(replace(id, '-', ''), "
        f"'[0-9a-f]{{{ID_DIGITS},}}')), count(*), "
        f"count(DISTINCT right(replace(id, '-', ''), {ID_DIGITS})) FROM {table}"
    ).fetchone()
    if invalid:
        raise RuntimeError(f"{invalid} prédios sem ID GERS hexadecimal: não há id numérico estável.")
    if distinct != total:
        raise RuntimeError(f"{total - distinct} prédios repetem o id numérico da feição.")


def write_input(code: str, parquet: Path, dest: Path, neighbors) -> dict:
    """Grava a entrada do perfil de prédios e devolve as contagens."""
    con = source.connect()
    try:
        read = f"read_parquet({source.quoted(parquet)})"
        margin = con.execute(
            f"SELECT id, ST_AsWKB(geometry) AS wkb FROM {read} WHERE NOT no_municipio"
        ).fetchnumpy()
        ids = np.asarray(margin["id"], dtype=object)
        drop = np.array([], dtype=object)
        if len(ids) and neighbors:
            points = shapely.point_on_surface(shapely.from_wkb([bytes(wkb) for wkb in margin["wkb"]]))
            drop = ids[owned_elsewhere(code, shapely.get_x(points), shapely.get_y(points), neighbors)]
        con.register("de_vizinho", {"id": drop if len(drop) else np.array([""], dtype=object)})
        con.execute(
            f"CREATE TEMP TABLE escolhidos AS SELECT id, \"class\", render_height, area_m2, geometry, "
            f"no_municipio FROM {read} WHERE id NOT IN (SELECT id FROM de_vizinho)"
        )
        _check_ids(con, "escolhidos")
        total, inside = con.execute(
            "SELECT count(*), count(*) FILTER (WHERE no_municipio) FROM escolhidos"
        ).fetchone()
        with atomic_path(dest) as tmp:
            con.execute(
                "COPY (SELECT * EXCLUDE (no_municipio) FROM escolhidos) "
                f"TO {source.quoted(tmp)} (FORMAT parquet, COMPRESSION zstd)"
            )
    finally:
        con.close()
    return {"predios": total, "noMunicipio": inside, "daMargem": total - inside, "deVizinhos": len(drop)}

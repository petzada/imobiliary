"""Overture Maps Buildings: Parquet público no S3 (anônimo), lido pelo DuckDB por bbox.

O recorte bruto de cada município fica em `<cache>/overture/{release}/{ibge}.parquet` e é baixado
uma vez por release. O Overture só mantém as releases recentes no S3.
"""

import time
from pathlib import Path

import duckdb

from lib import http
from lib.cache import atomic_path, cache_dir, read_json, write_json

CATALOG_URL = "https://stac.overturemaps.org/catalog.json"
# Índice oficial da release: bbox e endereço de cada arquivo (~150 KB).
INDEX_URL = "https://stac.overturemaps.org/{release}/collections.parquet"
REGION = "us-west-2"
COLUMNS = "id, geometry, bbox, sources, subtype, class, height, num_floors, is_underground"
# Máquina compartilhada de 16 GB: o excedente vai para disco.
MEMORY_LIMIT = "2GB"
THREADS = 4


def connect() -> duckdb.DuckDBPyConnection:
    tmp = cache_dir() / "tmp" / "duckdb"
    tmp.mkdir(parents=True, exist_ok=True)
    return duckdb.connect(
        config={
            "memory_limit": MEMORY_LIMIT,
            "threads": THREADS,
            "temp_directory": tmp.as_posix(),
            "extension_directory": (cache_dir() / "duckdb" / "extensions").as_posix(),
        }
    )


def quoted(value) -> str:
    """Literal SQL: `COPY` e `read_parquet` não aceitam parâmetro no caminho em todos os casos."""
    text = value.as_posix() if isinstance(value, Path) else str(value)
    return "'" + text.replace("'", "''") + "'"


def releases_dir() -> Path:
    return cache_dir() / "overture"


def raw_path(release: str, code: str) -> Path:
    return releases_dir() / release / f"{code}.parquet"


def latest_release(*, offline: bool = False) -> str:
    """Release mais recente do catálogo oficial; sem rede, a mais recente do cache."""
    if not offline:
        return http.get(CATALOG_URL).json()["latest"]
    cached = sorted(path.parent.name for path in releases_dir().glob("*/[1-5]??????.parquet"))
    if not cached:
        raise RuntimeError("Sem prédios do Overture em cache; rode sem --offline.")
    return cached[-1]


def index_path(release: str) -> Path:
    return releases_dir() / release / "collections.parquet"


def _intersects(bbox) -> str:
    west, south, east, north = (float(value) for value in bbox)
    return (
        f"bbox.xmin <= {east} AND bbox.xmax >= {west} AND "
        f"bbox.ymin <= {north} AND bbox.ymax >= {south}"
    )


def files_for(con, release: str, bbox, *, offline: bool = False) -> list[str]:
    """Só os arquivos da release que tocam o bbox (um ou poucos dos ~500)."""
    index = index_path(release)
    if not index.exists():
        if offline:
            raise RuntimeError(f"Sem o índice da release {release} em cache; rode sem --offline.")
        content = http.get(INDEX_URL.format(release=release)).content
        with atomic_path(index) as tmp:
            tmp.write_bytes(content)
    rows = con.execute(
        f"SELECT assets.aws.alternate.s3.href FROM read_parquet({quoted(index)}) "
        f"WHERE collection = 'building' AND {_intersects(bbox)} ORDER BY 1"
    ).fetchall()
    if not rows:
        raise RuntimeError(f"A release {release} não tem arquivo de prédios para o bbox {list(bbox)}.")
    return [href for (href,) in rows]


def _enable_s3(con) -> None:
    con.execute("INSTALL httpfs")  # extensão oficial do DuckDB, guardada no cache
    con.execute("LOAD httpfs")
    con.execute(f"SET s3_region = '{REGION}'")


def ensure_raw(con, release: str, code: str, bbox, *, offline: bool = False, log=print) -> Path:
    """Prédios que tocam o bbox [O, S, L, N], como vêm da fonte."""
    dest = raw_path(release, code)
    meta_path = dest.with_suffix(".json")
    meta = read_json(meta_path)
    if meta and meta["bbox"] == list(bbox) and dest.exists() and dest.stat().st_size == meta["bytes"]:
        return dest
    if offline:
        raise RuntimeError(f"Sem os prédios de {code} ({release}) em cache; rode sem --offline.")

    started = time.monotonic()
    files = files_for(con, release, bbox, offline=offline)
    if any(file.startswith("s3://") for file in files):
        _enable_s3(con)
    listed = ", ".join(quoted(file) for file in files)
    with atomic_path(dest) as tmp:
        con.execute(
            f"COPY (SELECT {COLUMNS} FROM read_parquet([{listed}], hive_partitioning = false) "
            f"WHERE {_intersects(bbox)}) TO {quoted(tmp)} (FORMAT parquet, COMPRESSION zstd)"
        )
    seconds = round(time.monotonic() - started, 1)
    meta = {"release": release, "files": files, "bbox": list(bbox), "bytes": dest.stat().st_size}
    write_json(meta_path, {**meta, "segundos": seconds})
    log(
        f"{code}: bruto do Overture {release} ({len(files)} arquivo(s)) com "
        f"{meta['bytes'] / 1e6:.1f} MB em {seconds} s"
    )
    return dest

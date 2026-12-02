"""Recorte OSM por município (E04-01). Uso: `pipeline/osm/extract.sh {ibge}... | --abc`."""

import argparse
import hashlib
import os
import time
from datetime import UTC, datetime
from pathlib import Path

import shapely

from ibge.municipios import ABC, ensure_municipality, load_geometry, validate_code
from lib.cache import cache_dir, read_json, write_json
from osm.brazil import ensure_brazil, replication_timestamp
from osm.cut import cut

# Aumente quando o algoritmo de recorte mudar: todos os municípios são refeitos.
VERSION = 1


def extract_path(code: str) -> Path:
    """Onde fica o recorte de um município (entrada de E04-04 e E04-05)."""
    return cache_dir() / "osm" / f"{validate_code(code)}.osm.pbf"


def _source(path: str | None, offline: bool, log) -> tuple[Path, dict]:
    if path:
        file = Path(path).resolve()
        stat = file.stat()
        return file, {
            "id": f"{stat.st_size}:{stat.st_mtime_ns}",
            "file": file.name,
            "osmTimestamp": replication_timestamp(file),
        }
    file, meta = ensure_brazil(offline=offline, log=log)
    return file, {"id": meta["md5"], "url": meta["url"], "osmTimestamp": meta["osmTimestamp"]}


def _is_current(code: str, fingerprint: str) -> bool:
    meta = read_json(extract_path(code).with_name(f"{code}.json"))
    file = extract_path(code)
    return (
        meta is not None
        and meta["fingerprint"] == fingerprint
        and file.exists()
        and file.stat().st_size == meta["bytes"]
    )


def extract(codes, *, source=None, offline=False, force=False, log=print) -> list[str]:
    """Gera os recortes pedidos e devolve os códigos que precisaram ser refeitos."""
    codes = list(dict.fromkeys(validate_code(code) for code in codes))
    municipalities = [ensure_municipality(code, offline=offline) for code in codes]
    source_file, source_meta = _source(source, offline, log)

    pending = []
    for municipality in municipalities:
        code = municipality["codigoIbge"]
        area = load_geometry(municipality["area"])
        key = f"{VERSION}:{source_meta['id']}:".encode() + shapely.to_wkb(area)
        fingerprint = hashlib.sha256(key).hexdigest()
        if not force and _is_current(code, fingerprint):
            log(f"{code} {municipality['nome']}: já atualizado")
        else:
            pending.append((municipality, area, fingerprint))
    if not pending:
        return []

    region = None
    try:
        if len(pending) > 1:
            # Lê o arquivo grande uma vez só: recorta a união e depois cada município dela.
            region = cache_dir() / "tmp" / f"regiao-{os.getpid()}.osm.pbf"
            started = time.monotonic()
            cut(source_file, shapely.union_all([area for _, area, _ in pending]), region)
            log(
                f"região de {len(pending)} municípios: {region.stat().st_size / 1e6:.1f} MB "
                f"em {time.monotonic() - started:.0f} s"
            )
        for municipality, area, fingerprint in pending:
            code = municipality["codigoIbge"]
            dest = extract_path(code)
            started = time.monotonic()
            counts = cut(region or source_file, area, dest)
            if not counts["nodes"]:
                dest.unlink()
                raise RuntimeError(f"{code}: o recorte saiu vazio; o arquivo de origem cobre a área?")
            meta = {
                "codigoIbge": code,
                "nome": municipality["nome"],
                "uf": municipality["uf"],
                "bbox": list(area.bounds),
                "marginMeters": municipality["marginMeters"],
                "bytes": dest.stat().st_size,
                **counts,
                "seconds": round(time.monotonic() - started, 1),
                "source": {k: v for k, v in source_meta.items() if k != "id"},
                "generatedAt": datetime.now(UTC).isoformat(timespec="seconds"),
                "fingerprint": fingerprint,
            }
            write_json(dest.with_name(f"{code}.json"), meta)
            log(
                f"{code} {meta['nome']}: {meta['bytes'] / 1e6:.1f} MB, {counts['nodes']} nós, "
                f"{counts['ways']} vias, {counts['relations']} relações em {meta['seconds']} s"
            )
    finally:
        if region:
            region.unlink(missing_ok=True)
    return [municipality["codigoIbge"] for municipality, _, _ in pending]


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(prog="extract.sh", description="Recorte OSM por município.")
    parser.add_argument("codes", nargs="*", metavar="ibge", help="códigos IBGE de 7 dígitos")
    parser.add_argument("--abc", action="store_true", help="os 7 municípios do ABC")
    parser.add_argument("--source", help="usa este .osm.pbf no lugar do extrato Brasil")
    parser.add_argument("--offline", action="store_true", help="usa só o que está no cache")
    parser.add_argument("--force", action="store_true", help="refaz mesmo se estiver atualizado")
    args = parser.parse_args(argv)
    codes = [*args.codes, *(ABC if args.abc else ())]
    if not codes:
        parser.error("informe ao menos um código IBGE ou --abc")
    try:
        for code in codes:
            validate_code(code)
    except ValueError as error:
        parser.error(str(error))

    started = time.monotonic()
    extract(codes, source=args.source, offline=args.offline, force=args.force)
    print(f"concluído em {time.monotonic() - started:.0f} s; saída em {cache_dir() / 'osm'}")


if __name__ == "__main__":
    main()

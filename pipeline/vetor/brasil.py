"""Base 2D do Brasil (E04-08, D32). Uso: `pipeline/vetor/brasil.sh [--offline] [--force] [--sem-mar]`.

Gera `brasil-base.pmtiles` (z0–z14: ruas, água, verde e rótulos; sem prédios nem relevo) do extrato
Brasil da Geofabrik, para o mapa fora da cobertura 3D (RF-42, RF-94). Roda uma vez por mês.
"""

import argparse
import hashlib
import shutil
from datetime import UTC, datetime
from pathlib import Path

from lib import planetiler
from lib.cache import cache_dir, read_json, write_json
from lib.tiles import measure
from osm.brazil import ensure_brazil
from vetor.build import BUDGET_MAX_KB, BUDGET_MEAN_KB, OCEAN_FILE, OSM_ATTRIBUTION, PROFILES, budget

# Aumente quando a orquestração mudar o resultado.
VERSION = 1
PROFILE = PROFILES / "Brasil.java"
ZOOMS = (0, 14)
# Temporários do Planetiler e saída usam cerca de 8 GB; o resto é folga para a máquina.
MIN_FREE_GB = 20
# O que não cabe no heap fica em arquivos mapeados no disco: a máquina não tem RAM para um país.
STORAGE = (
    "--storage=mmap",
    "--nodemap-type=sparsearray",
    "--nodemap-storage=mmap",
    "--multipolygon-geometry-storage=mmap",
)


def output_path() -> Path:
    """PMTiles do país (o E04-06 acrescenta a versão)."""
    return cache_dir() / "vetor" / "brasil-base.pmtiles"


def report_path() -> Path:
    return output_path().with_suffix(".json")


def _check_disk() -> None:
    free = shutil.disk_usage(cache_dir()).free / 1e9
    if free < MIN_FREE_GB:
        raise RuntimeError(f"Disco com {free:.0f} GB livres; o build do país pede {MIN_FREE_GB} GB.")


def build(*, ocean: bool = True, offline: bool = False, force: bool = False, log=print) -> dict | None:
    """Gera a base e devolve o relatório; `None` quando já está atualizada."""
    extract, meta = ensure_brazil(offline=offline, log=log)
    digest = hashlib.sha256(f"{VERSION}:{planetiler.VERSION}:{meta['md5']}:{ocean}:".encode())
    digest.update(PROFILE.read_bytes())
    fingerprint = digest.hexdigest()
    dest, previous = output_path(), read_json(report_path())
    if (
        not force
        and previous is not None
        and previous["fingerprint"] == fingerprint
        and dest.exists()
        and dest.stat().st_size == previous["bytes"]
    ):
        return None
    water = planetiler.sources_dir() / OCEAN_FILE
    if ocean and offline and not water.exists():
        raise RuntimeError(f"Sem os polígonos de mar em cache ({water}); rode sem --offline.")
    _check_disk()
    low, high = ZOOMS
    seconds = planetiler.run(
        dest,
        [
            f"--osm-path={extract}",
            f"--water_path={water if ocean else ''}",
            f"--minzoom={low}",
            f"--maxzoom={high}",
            f"--render_maxzoom={high}",
            *STORAGE,
        ],
        profile=PROFILE,
        logfile=dest.with_suffix(".log"),
        offline=offline,
        low_priority=True,
        log=log,
    )
    sizes = measure(dest)
    report = {
        "nome": dest.name,
        "dadosOsm": meta["osmTimestamp"],
        "origem": meta["url"],
        "mar": ocean,
        "segundos": seconds,
        **sizes,
        **budget(sizes),
        "atribuicoes": [OSM_ATTRIBUTION],
        "planetiler": {"versao": planetiler.VERSION, "heap": planetiler.HEAP},
        "geradoEm": datetime.now(UTC).isoformat(timespec="seconds"),
        "fingerprint": fingerprint,
    }
    write_json(report_path(), report)
    return report


def table(report: dict) -> str:
    """Tamanho por zoom em Markdown (KB = 1000 bytes, tiles comprimidos)."""
    lines = ["| Zoom | Tiles | Médio (KB) | Máximo (KB) | Orçamento |", "|---|---|---|---|---|"]
    for zoom, sizes in sorted(report["porZoom"].items(), key=lambda item: int(item[0])):
        ok = sizes["mediaKB"] <= BUDGET_MEAN_KB and sizes["maxKB"] <= BUDGET_MAX_KB
        lines.append(
            f"| {zoom} | {sizes['tiles']} | {sizes['mediaKB']} | {sizes['maxKB']} "
            f"| {'ok' if ok else 'FORA'} |"
        )
    return "\n".join(lines)


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(prog="brasil.sh", description="Base 2D do Brasil.")
    parser.add_argument("--sem-mar", action="store_true", help="não usa os polígonos de mar")
    parser.add_argument("--offline", action="store_true", help="usa só o que está no cache")
    parser.add_argument("--force", action="store_true", help="refaz mesmo se estiver atualizado")
    args = parser.parse_args(argv)
    report = build(ocean=not args.sem_mar, offline=args.offline, force=args.force)
    if report is None:
        print(f"{output_path().name}: já atualizado")
        report = read_json(report_path())
    print(table(report))
    print(
        f"{report['nome']}: {report['bytes'] / 1e6:.0f} MB, {report['tiles']} tiles, médio "
        f"{report['tileMedioKB']} KB, máximo {report['tileMaximoKB']} KB, build de "
        f"{report['segundos']:.0f} s; saída em {output_path().parent}"
    )
    if not report["dentroDoOrcamento"]:
        print(f"ATENÇÃO: fora do orçamento ({BUDGET_MEAN_KB}/{BUDGET_MAX_KB} KB)")


if __name__ == "__main__":
    main()

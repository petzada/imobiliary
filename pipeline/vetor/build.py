"""Tiles vetoriais por município (E04-04). Uso: `pipeline/vetor/build.sh {ibge}... | --abc`.

Gera `{ibge}-base.pmtiles` (z8–z14), `{ibge}-predios.pmtiles` (z14–z15) e `{ibge}-arvores.pmtiles`
(z15) com perfis próprios do Planetiler, a partir do recorte OSM (E04-01), dos prédios (E04-02) e
do entorno (E04-05), e confere o orçamento de tamanho dos tiles (PRD §9.7 e §9.9).
"""

import argparse
import hashlib
import shutil
import tempfile
import time
from datetime import UTC, datetime
from pathlib import Path

import shapely

from entorno import build as surroundings
from ibge.municipios import ABC, ensure_municipality, validate_code
from lib import planetiler
from lib.cache import cache_dir, read_json, write_json
from lib.tiles import measure
from osm.extract import extract_path
from predios import extract as buildings
from vetor import selecao

# Aumente quando a orquestração mudar o resultado: todos os municípios são refeitos.
VERSION = 1
PROFILES = Path(__file__).resolve().parent / "perfil"
KINDS = {
    "base": {"profile": "Base.java", "zooms": (8, 14)},
    "predios": {"profile": "Predios.java", "zooms": (14, 15)},
    "arvores": {"profile": "Arvores.java", "zooms": (15, 15)},
}
BUDGET_MEAN_KB, BUDGET_MAX_KB = 150, 500  # tile vetorial (PRD §9.7 e §9.9)
OSM_ATTRIBUTION = "© OpenStreetMap contributors (ODbL)"
OCEAN_FILE = "water-polygons-split-3857.zip"


def output_path(code: str, kind: str) -> Path:
    """PMTiles de um município (o E04-06 acrescenta a versão)."""
    return cache_dir() / "vetor" / f"{validate_code(code)}-{kind}.pmtiles"


def report_path(code: str) -> Path:
    return cache_dir() / "vetor" / f"{validate_code(code)}-vetor.json"


def _input(path: Path, step: str) -> dict:
    """Relatório de um passo anterior; sem ele não há o que processar."""
    meta = read_json(path.with_name(path.name.split(".")[0] + ".json"))
    if meta is None or not path.exists():
        raise RuntimeError(f"Falta {path.name}; rode antes: {step}")
    return meta


def _fingerprint(kind: str, *parts) -> str:
    digest = hashlib.sha256(f"{VERSION}:{planetiler.VERSION}:".encode())
    digest.update((PROFILES / KINDS[kind]["profile"]).read_bytes())
    for part in parts:
        digest.update(part if isinstance(part, bytes) else str(part).encode())
    return digest.hexdigest()


def _is_current(entry: dict | None, dest: Path, fingerprint: str) -> bool:
    return (
        entry is not None
        and entry["fingerprint"] == fingerprint
        and dest.exists()
        and dest.stat().st_size == entry["bytes"]
    )


def budget(sizes: dict) -> dict:
    """Média e máximo do arquivo inteiro (tiles comprimidos) contra o orçamento."""
    zooms = sizes["porZoom"].values()
    total = sum(z["tiles"] for z in zooms)
    mean = round(sum(z["tiles"] * z["mediaKB"] for z in zooms) / total, 1)
    largest = max(z["maxKB"] for z in zooms)
    # O máximo vale para cada tile; a média, para cada zoom (um zoom pesado não se dilui nos outros).
    within = largest <= BUDGET_MAX_KB and all(z["mediaKB"] <= BUDGET_MEAN_KB for z in zooms)
    return {"tiles": total, "tileMedioKB": mean, "tileMaximoKB": largest, "dentroDoOrcamento": within}


def _run(kind: str, code: str, options, *, offline: bool, log) -> dict:
    zoom_min, zoom_max = KINDS[kind]["zooms"]
    dest = output_path(code, kind)
    seconds = planetiler.run(
        dest,
        [f"--minzoom={zoom_min}", f"--maxzoom={zoom_max}", f"--render_maxzoom={zoom_max}", *options],
        profile=PROFILES / KINDS[kind]["profile"],
        logfile=dest.with_suffix(".log"),
        offline=offline,
        log=log,
    )
    sizes = measure(dest)
    return {"segundos": seconds, **sizes, **budget(sizes)}


def _surroundings(code: str, path: Path) -> dict:
    meta = read_json(surroundings.report_path(code))
    if meta is None or not path.exists():
        raise RuntimeError(f"Falta {path.name}; rode antes: pipeline/entorno/build.sh {code}")
    return meta


def _build_base(code: str, town: dict, entry, *, ocean: bool, offline: bool, force: bool, log):
    osm = extract_path(code)
    meta = _input(osm, f"pipeline/osm/extract.sh {code}")
    pois = surroundings.pois_path(code)
    labels = _surroundings(code, pois)["versoes"]["pois"]
    fingerprint = _fingerprint("base", meta["fingerprint"], labels, ocean)
    if not force and _is_current(entry, output_path(code, "base"), fingerprint):
        return None
    water = planetiler.sources_dir() / OCEAN_FILE
    if ocean and offline and not water.exists():
        raise RuntimeError(f"Sem os polígonos de mar em cache ({water}); rode sem --offline.")
    options = [
        f"--osm-path={osm}",
        f"--pois_path={pois}",
        f"--water_path={water if ocean else ''}",
        "--bounds=" + ",".join(str(value) for value in town["bbox"]),
    ]
    details = _run("base", code, options, offline=offline, log=log)
    return {**details, "dadosOsm": meta["source"]["osmTimestamp"], "fingerprint": fingerprint}


def _build_buildings(code: str, town: dict, entry, published, *, offline: bool, force: bool, log):
    parquet = buildings.output_path(code)
    meta = _input(parquet, f"pipeline/predios/extract.sh {code}")
    neighbors = selecao.neighbor_shapes(code, published, offline=offline)
    fingerprint = _fingerprint(
        "predios",
        meta["fingerprint"],
        *(part for other, boundary, _ in neighbors for part in (other, shapely.to_wkb(boundary))),
    )
    if not force and _is_current(entry, output_path(code, "predios"), fingerprint):
        return None
    (cache_dir() / "tmp").mkdir(parents=True, exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="predios-", dir=cache_dir() / "tmp"))
    try:
        chosen = folder / f"{code}.parquet"
        counts = selecao.write_input(code, parquet, chosen, neighbors)
        options = [f"--predios_path={chosen}", "--bounds=" + ",".join(str(v) for v in town["bbox"])]
        details = _run("predios", code, options, offline=offline, log=log)
    finally:
        shutil.rmtree(folder, ignore_errors=True)
    return {
        **details,
        **counts,
        "vizinhos": [other for other, _, _ in neighbors],
        "releaseOverture": meta["release"],
        "atribuicoes": meta["atribuicoes"],
        "fingerprint": fingerprint,
    }


def _build_trees(code: str, town: dict, entry, *, offline: bool, force: bool, log):
    trees = surroundings.trees_path(code)
    meta = _surroundings(code, trees)
    fingerprint = _fingerprint("arvores", meta["fingerprint"])
    if not force and _is_current(entry, output_path(code, "arvores"), fingerprint):
        return None
    options = [f"--arvores_path={trees}", "--bounds=" + ",".join(str(v) for v in town["bbox"])]
    details = _run("arvores", code, options, offline=offline, log=log)
    return {**details, "arvores": sum(meta["arvores"].values()), "fingerprint": fingerprint}


def build(codes, *, neighbors=(), ocean=True, offline=False, force=False, log=print) -> list[str]:
    """Gera os municípios pedidos e devolve os nomes dos arquivos refeitos.

    `neighbors` são outros municípios já publicados: os prédios deles saem da margem destes.
    """
    codes = list(dict.fromkeys(validate_code(code) for code in codes))
    published = sorted({*codes, *(validate_code(code) for code in neighbors)})
    done = []
    for code in codes:
        town = ensure_municipality(code, offline=offline)
        report = read_json(report_path(code)) or {"arquivos": {}}
        report.update(codigoIbge=code, nome=town["nome"], uf=town["uf"], bbox=town["bbox"])
        steps = {
            "base": lambda entry: _build_base(
                code, town, entry, ocean=ocean, offline=offline, force=force, log=log
            ),
            "predios": lambda entry: _build_buildings(
                code, town, entry, published, offline=offline, force=force, log=log
            ),
            "arvores": lambda entry: _build_trees(
                code, town, entry, offline=offline, force=force, log=log
            ),
        }
        for kind, step in steps.items():
            started = time.monotonic()
            entry = step(report["arquivos"].get(kind))
            name = output_path(code, kind).name
            if entry is None:
                log(f"{name}: já atualizado")
                continue
            report["arquivos"][kind] = {"nome": name, **entry}
            report["atribuicoes"] = list(
                dict.fromkeys(
                    [OSM_ATTRIBUTION, *report["arquivos"].get("predios", {}).get("atribuicoes", [])]
                )
            )
            report["planetiler"] = {"versao": planetiler.VERSION, "heap": planetiler.HEAP}
            report["geradoEm"] = datetime.now(UTC).isoformat(timespec="seconds")
            write_json(report_path(code), report)
            log(
                f"{name}: {entry['bytes'] / 1e6:.1f} MB, {entry['tiles']} tiles, médio "
                f"{entry['tileMedioKB']} KB, máximo {entry['tileMaximoKB']} KB "
                f"em {time.monotonic() - started:.0f} s"
            )
            if not entry["dentroDoOrcamento"]:
                log(f"{name}: ATENÇÃO, fora do orçamento ({BUDGET_MEAN_KB}/{BUDGET_MAX_KB} KB)")
            done.append(name)
    return done


def table(codes) -> str:
    """Tamanho por zoom em Markdown, a partir dos `.json` gerados (KB = 1000 bytes, comprimidos)."""
    lines = [
        "| Município | Arquivo | MB | Zoom | Tiles | Médio (KB) | Máximo (KB) | Orçamento |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for code in codes:
        report = read_json(report_path(code))
        for kind, entry in sorted(report["arquivos"].items()):
            for zoom, sizes in sorted(entry["porZoom"].items(), key=lambda item: int(item[0])):
                ok = sizes["mediaKB"] <= BUDGET_MEAN_KB and sizes["maxKB"] <= BUDGET_MAX_KB
                lines.append(
                    f"| {report['nome']} | {kind} | {entry['bytes'] / 1e6:.1f} | {zoom} "
                    f"| {sizes['tiles']} | {sizes['mediaKB']} | {sizes['maxKB']} "
                    f"| {'ok' if ok else 'FORA'} |"
                )
    return "\n".join(lines)


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(prog="build.sh", description="Tiles vetoriais por município.")
    parser.add_argument("codes", nargs="*", metavar="ibge", help="códigos IBGE de 7 dígitos")
    parser.add_argument("--abc", action="store_true", help="os 7 municípios do ABC")
    parser.add_argument(
        "--vizinhos", default="", help="outros municípios já publicados, separados por vírgula"
    )
    parser.add_argument("--sem-mar", action="store_true", help="não usa os polígonos de mar")
    parser.add_argument("--offline", action="store_true", help="usa só o que está no cache")
    parser.add_argument("--force", action="store_true", help="refaz mesmo se estiver atualizado")
    args = parser.parse_args(argv)
    codes = list(dict.fromkeys([*args.codes, *(ABC if args.abc else ())]))
    neighbors = [code for code in args.vizinhos.split(",") if code]
    if not codes:
        parser.error("informe ao menos um código IBGE ou --abc")
    try:
        for code in [*codes, *neighbors]:
            validate_code(code)
    except ValueError as error:
        parser.error(str(error))

    started = time.monotonic()
    build(codes, neighbors=neighbors, ocean=not args.sem_mar, offline=args.offline, force=args.force)
    print(table(codes))
    print(f"concluído em {time.monotonic() - started:.0f} s; saída em {cache_dir() / 'vetor'}")


if __name__ == "__main__":
    main()

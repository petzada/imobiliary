"""Santo André para a prova técnica (E04-00): base, prédios, relevo e `coverage.json`.

Uso: `node pipeline/python.mjs -m m0.build [--offline] [--force]`. Saída em `<cache>/m0/`.
"""

import argparse
import time
from datetime import UTC, datetime
from pathlib import Path

from pmtiles.reader import MmapSource, all_tiles

from ibge.municipios import ensure_municipality
from lib.cache import cache_dir, read_json, write_json
from m0 import planetiler, terrain
from osm.extract import extract, extract_path

CODE = "3547809"
ATTRIBUTIONS = [
    "© OpenStreetMap contributors (ODbL)",
    "© OpenMapTiles",
    terrain.ATTRIBUTION,
    "Limites municipais: IBGE",
]
# Perfil padrão sem mudanças; os prédios só vão para um arquivo próprio, como pede o manifesto.
LAYERS = {"base": ["--exclude-layers=building"], "predios": ["--only-layers=building"]}


def output_dir() -> Path:
    return cache_dir() / "m0"


def version_for(osm_timestamp: str) -> str:
    """Mês dos dados + `-m0`: nunca colide com as versões que o E04-07 publicar."""
    return f"{osm_timestamp[:7]}-m0"


def file_names(code: str, version: str) -> dict[str, str]:
    return {kind: f"{code}-{kind}.{version}.pmtiles" for kind in ("base", "predios", "dem")}


def manifest(town: dict, version: str, now: datetime) -> dict:
    """`coverage.json` no formato do ADR 0003 (`CoverageManifest`)."""
    return {
        "geradoEm": now.isoformat(timespec="seconds"),
        "atribuicoes": ATTRIBUTIONS,
        "base": None,
        "municipios": [
            {
                "codigoIbge": town["codigoIbge"],
                "nome": town["nome"],
                "uf": town["uf"],
                "versao": version,
                "bbox": town["bbox"],
                "arquivos": {**file_names(town["codigoIbge"], version), "arvores": None},
            }
        ],
    }


def measure(path: Path) -> dict:
    """Tamanho do arquivo e dos tiles (como guardados, isto é, comprimidos) por zoom."""
    zooms: dict[int, list[int]] = {}
    with path.open("rb") as file:
        source = MmapSource(file)
        for (z, _, _), data in all_tiles(source):
            zooms.setdefault(z, []).append(len(data))
        source = None  # solta o mmap antes de fechar o arquivo
    return {
        "bytes": path.stat().st_size,
        "porZoom": {
            z: {
                "tiles": len(sizes),
                "mediaKB": round(sum(sizes) / len(sizes) / 1000, 1),
                "maxKB": round(max(sizes) / 1000, 1),
            }
            for z, sizes in sorted(zooms.items())
        },
    }


def build(*, offline: bool = False, force: bool = False, log=print) -> Path:
    town = ensure_municipality(CODE, offline=offline)
    osm = extract_path(CODE)
    if not osm.exists():
        extract([CODE], offline=offline, log=log)
    osm_meta = read_json(osm.with_name(f"{CODE}.json"))
    version = version_for(osm_meta["source"]["osmTimestamp"])
    out = output_dir()
    files = {kind: out / name for kind, name in file_names(CODE, version).items()}

    report_path = out / "medicoes.json"
    report = read_json(report_path) or {}
    if report.get("versao") != version:
        report = {"versao": version, "arquivos": {}}
    report["osm"] = osm_meta["source"]
    report["planetiler"] = {"versao": planetiler.VERSION, "heap": planetiler.HEAP}

    for kind, dest in files.items():
        if dest.exists() and not force and kind in report["arquivos"]:
            log(f"{dest.name}: já gerado")
            continue
        log(f"gerando {dest.name}")
        if kind == "dem":
            details = terrain.build(dest, town["bbox"], offline=offline, log=log)
        else:
            seconds = planetiler.run(osm, dest, LAYERS[kind], offline=offline, log=log)
            details = {"segundos": seconds}
        report["arquivos"][kind] = {"nome": dest.name, **details, **measure(dest)}
        write_json(report_path, report)

    write_json(out / "coverage.json", manifest(town, version, datetime.now(UTC)))
    for entry in report["arquivos"].values():
        log(f"{entry['nome']}: {entry['bytes'] / 1e6:.2f} MB, gerado em {entry['segundos']} s")
    paths = " ".join(f'"{path.as_posix()}"' for path in [*files.values(), out / "coverage.json"])
    log(f"publicar no R2 local:\n  pnpm --filter @imobiliary/tiles r2:put {paths}")
    return out


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(prog="m0.build", description="Santo André para o E05-01.")
    parser.add_argument("--offline", action="store_true", help="usa só o que está no cache")
    parser.add_argument("--force", action="store_true", help="refaz arquivos já gerados")
    args = parser.parse_args(argv)
    started = time.monotonic()
    out = build(offline=args.offline, force=args.force)
    print(f"concluído em {time.monotonic() - started:.0f} s; saída em {out}")


if __name__ == "__main__":
    main()

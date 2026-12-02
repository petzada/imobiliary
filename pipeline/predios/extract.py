"""Prédios por município (E04-02). Uso: `pipeline/predios/extract.sh {ibge}... | --abc`.

Entram os prédios cujo ponto interno cai na área (limite do IBGE + 2 km), com o contorno inteiro.
`no_municipio` marca os que caem dentro do limite oficial.
"""

import argparse
import hashlib
import time
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import shapely

from ibge.municipios import ABC, ensure_municipality, load_geometry, validate_code
from lib.cache import atomic_path, cache_dir, read_json, write_json
from predios import rules, source

# Aumente quando as regras ou as colunas mudarem: todos os municípios são refeitos.
VERSION = 1
ATTRIBUTION = "© OpenStreetMap contributors, Overture Maps Foundation (ODbL)"
OTHER_ATTRIBUTIONS = {
    "Esri Community Maps": "Esri Community Maps contributors (CC BY 4.0)",
    "Google Open Buildings": "Google Open Buildings (CC BY 4.0)",
    "Microsoft ML Buildings": "Microsoft Global ML Building Footprints (ODbL)",
}
METERS_PER_DEGREE = (111_320, 110_574)  # longitude (no equador) e latitude


def output_path(code: str) -> Path:
    """GeoParquet de um município (entrada do E04-04); o relatório fica no `.json` ao lado."""
    return cache_dir() / "predios" / f"{validate_code(code)}.parquet"


def _dataset_of(prop: str) -> str:
    """Conjunto que forneceu o atributo: a fonte específica dele ou, sem ela, a do prédio."""
    return (
        f"coalesce(list_filter(sources, lambda s: s.property = '/properties/{prop}')[1].dataset, "
        "list_filter(sources, lambda s: coalesce(s.property, '') = '')[1].dataset)"
    )


def _read(con, raw: Path) -> dict[str, list]:
    columns = con.execute(
        "SELECT id, ST_AsWKB(geometry) AS wkb, subtype, class AS overture_class, height, num_floors, "
        "coalesce(is_underground, false) AS underground, "
        f"{_dataset_of('height')} AS height_dataset, {_dataset_of('num_floors')} AS floors_dataset, "
        f"{_dataset_of('')} AS dataset FROM read_parquet({source.quoted(raw)})"
    ).fetchnumpy()
    return {name: values.tolist() for name, values in columns.items()}  # nulos viram None


def select(rows: dict[str, list], area, boundary) -> tuple[dict[str, np.ndarray], list[str]]:
    """Colunas calculadas dos prédios que ficam, e o conjunto de origem de cada contorno."""
    geometries = shapely.from_wkb([bytes(wkb) for wkb in rows["wkb"]])
    points = shapely.point_on_surface(geometries)
    x, y = shapely.get_x(points), shapely.get_y(points)
    shapely.prepare(area)
    shapely.prepare(boundary)
    keep = shapely.contains_xy(area, x, y) & ~np.array(rows["underground"], dtype=bool)
    square_meters = (
        shapely.area(geometries) * METERS_PER_DEGREE[0] * np.cos(np.radians(y)) * METERS_PER_DEGREE[1]
    )

    kept = np.flatnonzero(keep)
    described = [
        rules.describe(
            rows["overture_class"][i],
            rows["subtype"][i],
            square_meters[i],
            rules.trusted(rows["height"][i], rows["height_dataset"][i]),
            rules.trusted(rows["num_floors"][i], rows["floors_dataset"][i]),
        )
        for i in kept
    ]
    classes, class_sources, heights, height_sources = zip(*described) if described else ([],) * 4
    columns = {
        "id": np.array([rows["id"][i] for i in kept], dtype=object),
        "class": np.array(classes, dtype=object),
        "render_height": np.array(heights, dtype="float64"),
        "altura_fonte": np.array(height_sources, dtype=object),
        "classe_fonte": np.array(class_sources, dtype=object),
        "area_m2": np.round(square_meters[kept], 1),
        "fonte_contorno": np.array([rows["dataset"][i] or "desconhecida" for i in kept], dtype=object),
        "no_municipio": shapely.contains_xy(boundary, x[kept], y[kept]),
    }
    return columns, sorted(set(columns["fonte_contorno"].tolist()))


def _write(con, raw: Path, columns: dict[str, np.ndarray], dest: Path) -> None:
    con.register("calculado", columns)
    try:
        with atomic_path(dest) as tmp:
            con.execute(
                'COPY (SELECT r.id, c."class", c.render_height, c.altura_fonte, c.classe_fonte, '
                'r."class" AS overture_class, r.subtype AS overture_subtype, r.num_floors, '
                "c.area_m2, c.fonte_contorno, c.no_municipio, r.geometry, r.bbox "
                f"FROM read_parquet({source.quoted(raw)}) r JOIN calculado c ON c.id = r.id "
                # Vizinhos no mapa ficam no mesmo grupo de linhas.
                "ORDER BY floor(r.bbox.xmin * 100), floor(r.bbox.ymin * 100), r.id) "
                f"TO {source.quoted(tmp)} (FORMAT parquet, COMPRESSION zstd)"
            )
    finally:
        con.unregister("calculado")


def coverage(columns: dict[str, np.ndarray]) -> dict:
    """Contagens e percentuais dos prédios dentro do limite oficial."""
    inside = columns["no_municipio"]
    total = int(inside.sum())

    def counts(name: str) -> dict[str, int]:
        return dict(sorted(Counter(columns[name][inside].tolist()).items()))

    def percent(count: int) -> float:
        return round(100 * count / total, 2) if total else 0.0

    heights = {key: 0 for key in ("altura", "pavimentos", "padrao")} | counts("altura_fonte")
    return {
        "predios": total,
        "prediosComMargem": len(inside),
        "alturaPorOrigem": heights,
        # `height` da fonte; com dado real inclui também os calculados por pavimentos.
        "pctAlturaMedida": percent(heights["altura"]),
        "pctComDadoReal": percent(heights["altura"] + heights["pavimentos"]),
        "classes": counts("class"),
        "classeInferida": counts("classe_fonte").get("inferida", 0),
        "fontesContorno": counts("fonte_contorno"),
    }


def _is_current(code: str, fingerprint: str) -> bool:
    dest = output_path(code)
    meta = read_json(dest.with_suffix(".json"))
    return (
        meta is not None
        and meta["fingerprint"] == fingerprint
        and dest.exists()
        and dest.stat().st_size == meta["bytes"]
    )


def extract(codes, *, release=None, offline=False, force=False, log=print) -> list[str]:
    """Gera os municípios pedidos e devolve os códigos que precisaram ser refeitos."""
    codes = list(dict.fromkeys(validate_code(code) for code in codes))
    towns = [ensure_municipality(code, offline=offline) for code in codes]
    release = release or source.latest_release(offline=offline)
    done = []
    con = source.connect()
    try:
        for town in towns:
            code = town["codigoIbge"]
            area, boundary = load_geometry(town["area"]), load_geometry(town["boundary"])
            key = f"{VERSION}:{release}:".encode() + shapely.to_wkb(area) + shapely.to_wkb(boundary)
            fingerprint = hashlib.sha256(key).hexdigest()
            if not force and _is_current(code, fingerprint):
                log(f"{code} {town['nome']}: já atualizado ({release})")
                continue
            started = time.monotonic()
            raw = source.ensure_raw(con, release, code, area.bounds, offline=offline, log=log)
            columns, datasets = select(_read(con, raw), area, boundary)
            if not columns["no_municipio"].any():
                raise RuntimeError(f"{code}: nenhum prédio dentro do município; confira a origem.")
            dest = output_path(code)
            _write(con, raw, columns, dest)
            report = {
                "codigoIbge": code,
                "nome": town["nome"],
                "uf": town["uf"],
                "bbox": list(area.bounds),
                "release": release,
                **coverage(columns),
                "atribuicoes": [
                    ATTRIBUTION,
                    *(OTHER_ATTRIBUTIONS[name] for name in datasets if name in OTHER_ATTRIBUTIONS),
                ],
                "bytes": dest.stat().st_size,
                "segundos": round(time.monotonic() - started, 1),
                "geradoEm": datetime.now(UTC).isoformat(timespec="seconds"),
                "fingerprint": fingerprint,
            }
            write_json(dest.with_suffix(".json"), report)
            log(
                f"{code} {town['nome']}: {report['predios']} prédios "
                f"({report['prediosComMargem']} com a margem), altura medida em "
                f"{report['pctAlturaMedida']}%, {report['bytes'] / 1e6:.1f} MB em {report['segundos']} s"
            )
            done.append(code)
    finally:
        con.close()
    return done


def table(codes) -> str:
    """Relatório de cobertura em Markdown, a partir dos `.json` gerados."""
    lines = [
        "| Município | Prédios no limite | Com a margem | Altura medida | Por pavimentos | Padrão | MB |",
        "|---|---|---|---|---|---|---|",
    ]
    for code in codes:
        r = read_json(output_path(code).with_suffix(".json"))
        origin = r["alturaPorOrigem"]
        share = {key: f"{100 * value / r['predios']:.1f}%" for key, value in origin.items()}
        lines.append(
            f"| {r['nome']} | {r['predios']} | {r['prediosComMargem']} | {share['altura']} "
            f"| {share['pavimentos']} | {share['padrao']} | {r['bytes'] / 1e6:.1f} |"
        )
    return "\n".join(lines)


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(prog="extract.sh", description="Prédios Overture por município.")
    parser.add_argument("codes", nargs="*", metavar="ibge", help="códigos IBGE de 7 dígitos")
    parser.add_argument("--abc", action="store_true", help="os 7 municípios do ABC")
    parser.add_argument("--release", help="release do Overture (padrão: a mais recente)")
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
    extract(codes, release=args.release, offline=args.offline, force=args.force)
    print(table(codes))
    print(f"concluído em {time.monotonic() - started:.0f} s; saída em {cache_dir() / 'predios'}")


if __name__ == "__main__":
    main()

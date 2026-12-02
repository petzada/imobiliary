"""Entorno por município (E04-05). Uso: `pipeline/entorno/build.sh {ibge}... | --abc`.

Do recorte OSM saem: os pontos de interesse (tabela `poi` e rótulos da base), as ruas nomeadas
(`street_segment`), os bairros (`neighborhood`) e as árvores (`{ibge}-arvores.pmtiles`, E04-04).
A carga no banco é do `pnpm db:load-geo`.
"""

import argparse
import hashlib
import json
import time
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import shapely

from entorno import arvores, leitura, regras, ruas
from ibge.municipios import ABC, ensure_municipality, load_geometry, validate_code
from lib.cache import atomic_path, cache_dir, read_json, write_json
from osm.extract import extract_path
from predios import extract as buildings
from predios import source
from vetor import selecao

# Aumente quando as regras mudarem: todos os municípios são refeitos.
VERSION = 1
ATTRIBUTION = "© OpenStreetMap contributors (ODbL)"


def _path(code: str, name: str) -> Path:
    return cache_dir() / "entorno" / f"{validate_code(code)}-{name}"


def data_path(code: str) -> Path:
    """Carga do banco (`pnpm db:load-geo`): pontos de interesse, ruas e bairros."""
    return _path(code, "geo.json")


def pois_path(code: str) -> Path:
    return _path(code, "pois.parquet")


def trees_path(code: str) -> Path:
    return _path(code, "arvores.parquet")


def report_path(code: str) -> Path:
    return _path(code, "entorno.json")


def _meta(path: Path, step: str) -> dict:
    meta = read_json(path.with_name(path.name.split(".")[0] + ".json"))
    if meta is None or not path.exists():
        raise RuntimeError(f"Falta {path.name}; rode antes: {step}")
    return meta


def content_version(osm_timestamp: str, rows) -> str:
    """Mês dos dados + resumo do conteúdo: só muda quando alguma linha muda."""
    canonical = json.dumps(rows, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return f"{osm_timestamp[:7]}-{hashlib.sha256(canonical.encode()).hexdigest()[:10]}"


def write_points(dest: Path, columns: dict[str, tuple[str, np.ndarray]], lon, lat) -> None:
    """GeoParquet de pontos para o Planetiler. `columns`: nome -> (tipo SQL, valores)."""
    count = len(lon)
    pad = count == 0  # o DuckDB não registra coluna vazia
    hexes = shapely.to_wkb(shapely.points(np.round(lon, 7), np.round(lat, 7)), hex=True)
    table = {name: np.array([""], dtype=object) if pad else values for name, (_, values) in columns.items()}
    table["wkb"] = np.array([shapely.to_wkb(shapely.points(0, 0), hex=True)], dtype=object) if pad else hexes
    selected = ", ".join(
        f"try_cast({name} AS {kind}) AS {name}" for name, (kind, _) in columns.items()
    )
    con = source.connect()
    try:
        con.register("pontos", table)
        with atomic_path(dest) as tmp:
            con.execute(
                f"COPY (SELECT {selected}, ST_GeomFromWKB(from_hex(wkb)) AS geometry FROM pontos "
                f"{'WHERE false' if pad else ''}) TO {source.quoted(tmp)} (FORMAT parquet, COMPRESSION zstd)"
            )
    finally:
        con.close()


def building_shapes(code: str):
    """Contornos dos prédios da área: nenhuma árvore amostrada cai sobre eles."""
    path = buildings.output_path(code)
    _meta(path, f"pipeline/predios/extract.sh {code}")
    con = source.connect()
    try:
        wkb = con.execute(f"SELECT ST_AsWKB(geometry) AS wkb FROM read_parquet({source.quoted(path)})")
        return shapely.from_wkb([bytes(value) for value in wkb.fetchnumpy()["wkb"].tolist()])
    finally:
        con.close()


class Territory:
    """Onde fica cada ponto em relação ao pacote de um município."""

    def __init__(self, town: dict, neighbors):
        self.boundary = load_geometry(town["boundary"])
        self.area = load_geometry(town["area"])
        self.code = town["codigoIbge"]
        self.neighbors = neighbors
        shapely.prepare(self.boundary)
        shapely.prepare(self.area)

    def inside(self, lon, lat) -> np.ndarray:
        """Dentro do limite oficial."""
        return shapely.contains_xy(self.boundary, lon, lat)

    def owned(self, lon, lat) -> np.ndarray:
        """Do pacote: dentro do limite, ou na margem sem dono entre os publicados."""
        lon, lat = np.asarray(lon, dtype=float), np.asarray(lat, dtype=float)
        margin = shapely.contains_xy(self.area, lon, lat) & ~self.inside(lon, lat)
        margin[margin] = ~selecao.owned_elsewhere(self.code, lon[margin], lat[margin], self.neighbors)
        return self.inside(lon, lat) | margin


def _keep(records, where) -> list:
    if not records:
        return []
    mask = where([r["lon"] for r in records], [r["lat"] for r in records])
    return [record for record, ok in zip(records, mask) if ok]


def points_of_interest(found: leitura.Extract, territory: Territory) -> list[dict]:
    order = {kind: index for index, kind in enumerate(regras.CATEGORIES)}
    ranked = sorted(found.pois, key=lambda r: (order[r["categoria"]], r["ordem"]))
    # A duplicata sai antes do recorte: vizinhos escolhem o mesmo representante.
    unique = regras.dedupe(ranked, regras.same_poi)
    return sorted(
        (
            {"id": r["id"], "categoria": r["categoria"], "nome": r["nome"],
             "lon": round(r["lon"], 7), "lat": round(r["lat"], 7)}
            for r in _keep(unique, territory.owned)
        ),
        key=lambda r: r["id"],
    )


def neighborhoods(found: leitura.Extract, territory: Territory) -> list[dict]:
    ranked = sorted(_keep(found.places, territory.inside), key=lambda r: r["ordem"])
    rows = []
    for record in regras.dedupe(ranked, regras.same_neighborhood):
        shape = record["geom"]
        if shape is None:
            shape = shapely.Point(record["lon"], record["lat"])
        elif shape.geom_type == "Polygon":
            shape = shapely.MultiPolygon([shape])
        rows.append(
            {
                "id": f"osm-{territory.code}-{record['id']}",
                "nome": record["nome"],
                "geom": shapely.to_wkt(shape, rounding_precision=7),
            }
        )
    return sorted(rows, key=lambda r: r["id"])


def _build_one(code: str, town: dict, neighbors, osm_meta: dict) -> dict:
    territory = Territory(town, neighbors)
    found = leitura.read(extract_path(code))
    pois = points_of_interest(found, territory)
    streets = ruas.segments(code, found.roads, territory.inside)
    places = neighborhoods(found, territory)
    if not streets:
        raise RuntimeError(f"{code}: nenhuma rua com nome dentro do município; confira o recorte.")
    timestamp = osm_meta["source"]["osmTimestamp"]
    data = {
        "codigoIbge": code,
        "cidade": town["nome"],
        "uf": town["uf"],
        "dadosOsm": timestamp,
        "versoes": {
            "pois": content_version(timestamp, pois),
            "ruas": content_version(timestamp, streets),
            "bairros": content_version(timestamp, places),
        },
        "pois": pois,
        "ruas": streets,
        "bairros": places,
    }
    with atomic_path(data_path(code)) as tmp:
        tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    write_points(
        pois_path(code),
        {
            "class": ("VARCHAR", np.array([p["categoria"] for p in pois], dtype=object)),
            "name": ("VARCHAR", np.array([p["nome"] for p in pois], dtype=object)),
        },
        [p["lon"] for p in pois],
        [p["lat"] for p in pois],
    )

    trees = arvores.plant(found, building_shapes(code), territory.area)
    mine = territory.owned(trees["lon"], trees["lat"])
    trees = {name: values[mine] for name, values in trees.items()}
    _, first = np.unique(trees["id"], return_index=True)
    trees = {name: values[np.sort(first)] for name, values in trees.items()}
    write_points(
        trees_path(code),
        {
            "id": ("BIGINT", trees["id"]),
            "especie": ("VARCHAR", trees["especie"]),
            "porte": ("VARCHAR", trees["porte"]),
        },
        trees["lon"],
        trees["lat"],
    )
    return {
        "codigoIbge": code,
        "nome": town["nome"],
        "versoes": data["versoes"],
        "pois": dict(sorted(Counter(p["categoria"] for p in pois).items())),
        "ruas": len(streets),
        "bairros": len(places),
        "arvores": dict(sorted(Counter(trees["origem"].tolist()).items())),
        "atribuicoes": [ATTRIBUTION],
        "dadosOsm": timestamp,
        "bytes": data_path(code).stat().st_size,
    }


def build(codes, *, neighbors=(), offline=False, force=False, log=print) -> list[str]:
    """Gera os municípios pedidos e devolve os códigos refeitos. `neighbors`: já publicados."""
    codes = list(dict.fromkeys(validate_code(code) for code in codes))
    published = sorted({*codes, *(validate_code(code) for code in neighbors)})
    done = []
    for code in codes:
        town = ensure_municipality(code, offline=offline)
        osm_meta = _meta(extract_path(code), f"pipeline/osm/extract.sh {code}")
        buildings_meta = _meta(buildings.output_path(code), f"pipeline/predios/extract.sh {code}")
        others = selecao.neighbor_shapes(code, published, offline=offline)
        digest = hashlib.sha256(
            f"{VERSION}:{osm_meta['fingerprint']}:{buildings_meta['fingerprint']}".encode()
        )
        for other, boundary, _ in others:
            digest.update(other.encode() + shapely.to_wkb(boundary))
        fingerprint = digest.hexdigest()
        previous = read_json(report_path(code))
        outputs = (data_path(code), pois_path(code), trees_path(code))
        if (
            not force
            and previous
            and previous["fingerprint"] == fingerprint
            and all(path.exists() for path in outputs)
        ):
            log(f"{code} {town['nome']}: já atualizado")
            continue
        started = time.monotonic()
        report = _build_one(code, town, others, osm_meta)
        report.update(
            fingerprint=fingerprint,
            vizinhos=[other for other, _, _ in others],
            segundos=round(time.monotonic() - started, 1),
            geradoEm=datetime.now(UTC).isoformat(timespec="seconds"),
        )
        write_json(report_path(code), report)
        log(
            f"{code} {town['nome']}: {sum(report['pois'].values())} pontos de interesse, "
            f"{report['ruas']} trechos de rua, {report['bairros']} bairros, "
            f"{sum(report['arvores'].values())} árvores em {report['segundos']} s"
        )
        done.append(code)
    return done


def table(codes) -> str:
    columns = " | ".join(regras.CATEGORIES)
    lines = [
        f"| Município | {columns} | Trechos de rua | Bairros | Árvores (OSM / áreas / calçadas) |",
        "|" + "---|" * (len(regras.CATEGORIES) + 4),
    ]
    for code in codes:
        r = read_json(report_path(code))
        counts = " | ".join(str(r["pois"].get(kind, 0)) for kind in regras.CATEGORIES)
        trees = " / ".join(str(r["arvores"].get(k, 0)) for k in ("osm", "area_verde", "calcada"))
        lines.append(f"| {r['nome']} | {counts} | {r['ruas']} | {r['bairros']} | {trees} |")
    return "\n".join(lines)


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(prog="build.sh", description="Entorno por município.")
    parser.add_argument("codes", nargs="*", metavar="ibge", help="códigos IBGE de 7 dígitos")
    parser.add_argument("--abc", action="store_true", help="os 7 municípios do ABC")
    parser.add_argument("--vizinhos", default="", help="outros já publicados, separados por vírgula")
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
    build(codes, neighbors=neighbors, offline=args.offline, force=args.force)
    print(table(codes))
    files = " ".join(f'"{data_path(code).as_posix()}"' for code in codes)
    print(f"carregar no banco:\n  pnpm db:load-geo {files}")
    print(f"concluído em {time.monotonic() - started:.0f} s; saída em {cache_dir() / 'entorno'}")


if __name__ == "__main__":
    main()

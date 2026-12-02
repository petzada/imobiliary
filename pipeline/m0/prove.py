"""Prova do E04-00: lê o que foi publicado pelo Worker de tiles local, como o mapa vai ler.

Uso, com `pnpm --filter @imobiliary/tiles dev` no ar: `node pipeline/python.mjs -m m0.prove`.
"""

import argparse
import time
import warnings

import requests
from rasterio.errors import NotGeoreferencedWarning
from rasterio.io import MemoryFile

from m0 import terrain
from m0.build import CODE

# Centro de Santo André (a mesma origem do protótipo), entre 700 e 850 m de altitude.
CENTER = (-46.533, -23.659)
CENTER_METERS = (700, 850)


def _varint(data: bytes, at: int) -> tuple[int, int]:
    value = shift = 0
    while True:
        byte = data[at]
        at += 1
        value |= (byte & 0x7F) << shift
        if byte < 0x80:
            return value, at
        shift += 7


def _fields(data: bytes):
    """Campos de uma mensagem protobuf (só os tipos que o formato MVT usa)."""
    at = 0
    while at < len(data):
        key, at = _varint(data, at)
        number, wire = key >> 3, key & 7
        if wire == 0:
            value, at = _varint(data, at)
        elif wire == 2:
            size, at = _varint(data, at)
            value, at = data[at : at + size], at + size
        elif wire in (1, 5):
            size = 8 if wire == 1 else 4
            value, at = data[at : at + size], at + size
        else:
            raise ValueError(f"Tile vetorial inválido (tipo {wire})")
        yield number, value


def mvt_layers(tile: bytes) -> dict[str, dict]:
    """Camadas de um tile MVT: nº de feições e nomes dos atributos."""
    layers = {}
    for number, layer in _fields(tile):
        if number != 3:
            continue
        fields = list(_fields(layer))
        name = next(value for field, value in fields if field == 1).decode()
        layers[name] = {
            "feicoes": sum(field == 2 for field, _ in fields),
            "atributos": [value.decode() for field, value in fields if field == 3],
        }
    return layers


def elevations(png: bytes):
    """Altitudes em metros de um tile Terrarium: R·256 + G + B/256 − 32768."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", NotGeoreferencedWarning)  # o PNG do tile não tem georreferência
        with MemoryFile(png) as memory, memory.open() as image:
            red, green, blue = (image.read(band).astype("float64") for band in (1, 2, 3))
    return red * 256 + green + blue / 256 - 32768


def _expect(condition, message: str) -> None:
    if not condition:
        raise SystemExit(f"FALHOU: {message}")


def prove(base_url: str, log=print) -> None:
    session = requests.Session()

    def fetch(path: str, status: int = 200, **headers):
        started = time.monotonic()
        response = session.get(f"{base_url}{path}", headers=headers, timeout=60)
        _expect(response.status_code == status, f"{path}: {response.status_code}, não {status}")
        response.ms = round((time.monotonic() - started) * 1000)
        return response

    coverage = fetch("/coverage.json").json()
    town = next(m for m in coverage["municipios"] if m["codigoIbge"] == CODE)
    log(f"coverage.json: {town['nome']} {town['versao']}, bbox {town['bbox']}")
    names = {kind: file.removesuffix(".pmtiles") for kind, file in town["arquivos"].items() if file}

    for kind, name in names.items():
        info = fetch(f"/{name}.json")
        data = info.json()
        layers = [layer["id"] for layer in data.get("vector_layers") or []]
        log(f"{name}: z{data['minzoom']}–{data['maxzoom']} {', '.join(layers)}")
        _expect("immutable" in info.headers["cache-control"], f"{name}: sem cache imutável")
        raw = fetch(f"/{name}.pmtiles", 206, range="bytes=0-6")
        _expect(raw.content == b"PMTiles", f"{name}: range do arquivo cru")

    x, y = terrain.tile_of(*CENTER, 14)
    wanted = {"base": "transportation", "predios": "building"}
    for kind, layer in wanted.items():
        response = fetch(f"/{names[kind]}/14/{x}/{y}.mvt")
        found = mvt_layers(response.content)
        summary = ", ".join(f"{key}={value['feicoes']}" for key, value in sorted(found.items()))
        log(f"{kind} z14/{x}/{y}: {len(response.content)} bytes, {response.ms} ms; {summary}")
        _expect(found.get(layer, {}).get("feicoes"), f"{kind}: sem feições em `{layer}`")
        if kind == "predios":
            _expect("render_height" in found[layer]["atributos"], "prédios sem render_height")
            _expect(list(found) == ["building"], "o arquivo de prédios tem outras camadas")
        else:
            _expect("building" not in found, "a base repete os prédios")

    response = fetch(f"/{names['dem']}/14/{x}/{y}.png")
    heights = elevations(response.content)
    column, row = (int(value % 1 * terrain.TILE_PIXELS) for value in terrain.mercator(*CENTER, 14))
    center = float(heights[row, column])
    log(
        f"relevo z14/{x}/{y}: {len(response.content)} bytes, {response.ms} ms; centro {center:.1f} m, "
        f"tile de {heights.min():.1f} a {heights.max():.1f} m"
    )
    _expect(CENTER_METERS[0] < center < CENTER_METERS[1], f"altitude implausível no centro: {center}")

    expected = terrain.tiles_for(town["bbox"])
    low, high = float("inf"), float("-inf")
    for z, tx, ty in expected:
        values = elevations(fetch(f"/{names['dem']}/{z}/{tx}/{ty}.png").content)
        low, high = min(low, values.min()), max(high, values.max())
    log(f"relevo: {len(expected)} tiles do bbox (z8–z14) servidos, de {low:.1f} a {high:.1f} m")
    fetch(f"/{names['base']}/14/0/0.mvt", 204)  # fora do recorte
    log("PROVA OK")


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(prog="m0.prove")
    parser.add_argument("--url", default="http://127.0.0.1:8788", help="Worker de tiles local")
    prove(parser.parse_args(argv).url.rstrip("/"))


if __name__ == "__main__":
    main()

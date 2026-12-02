"""Leitura mínima de tiles vetoriais (MVT) de um PMTiles, para conferir o que foi gerado."""

import gzip
import struct
from pathlib import Path

from pmtiles.reader import MmapSource, Reader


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


def _packed(data: bytes) -> list[int]:
    values, at = [], 0
    while at < len(data):
        value, at = _varint(data, at)
        values.append(value)
    return values


def _value(data: bytes):
    number, raw = next(iter(_fields(data)))
    if number == 1:
        return raw.decode()
    if number == 2:
        return struct.unpack("<f", raw)[0]
    if number == 3:
        return struct.unpack("<d", raw)[0]
    if number == 4:
        return raw - (1 << 64) if raw >= 1 << 63 else raw
    if number == 6:
        return (raw >> 1) ^ -(raw & 1)
    return bool(raw) if number == 7 else raw


def decode(tile: bytes) -> dict[str, list[dict]]:
    """Camadas de um tile MVT: de cada feição, `id`, `tipo` (1 ponto, 2 linha, 3 área) e `atributos`."""
    layers = {}
    for number, layer in _fields(tile):
        if number != 3:
            continue
        fields = list(_fields(layer))
        name = next(value for field, value in fields if field == 1).decode()
        keys = [value.decode() for field, value in fields if field == 3]
        values = [_value(value) for field, value in fields if field == 4]
        features = []
        for field, raw in fields:
            if field != 2:
                continue
            parts = dict(_fields(raw))
            tags = _packed(parts.get(2, b""))
            features.append(
                {
                    "id": parts.get(1),
                    "tipo": parts.get(3, 0),
                    "atributos": {keys[k]: values[v] for k, v in zip(tags[::2], tags[1::2])},
                }
            )
        layers[name] = features
    return layers


def read_tile(path: Path, z: int, x: int, y: int) -> dict[str, list[dict]]:
    """Tile `z/x/y` de um PMTiles já decodificado; vazio se não existir."""
    with path.open("rb") as file:
        source = MmapSource(file)
        data = Reader(source).get(z, x, y)
        source = None  # solta o mmap antes de fechar o arquivo
    if data is None:
        return {}
    return decode(gzip.decompress(data) if data[:2] == b"\x1f\x8b" else data)

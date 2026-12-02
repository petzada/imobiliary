"""Ruas nomeadas em trechos de quadra (`street_segment`).

O nível "rua" publica o meio do trecho mais próximo (docs/db.md): uma via longa mapeada como uma
linha só jogaria o ponto a quilômetros. A via é cortada nos cruzamentos e, onde faltarem, em
pedaços de no máximo 250 m.
"""

import math
from collections import Counter

from entorno import regras

# Vias onde se mora ou se trabalha; rodovias expressas, calçadas e trilhas ficam fora.
CLASSES = {
    **{name: name for name in ("trunk", "primary", "secondary", "tertiary", "residential")},
    **{f"{name}_link": name for name in ("trunk", "primary", "secondary", "tertiary")},
    "unclassified": "residential",
    "living_street": "residential",
    "road": "residential",
    "service": "service",
    "pedestrian": "pedestrian",
}
MIN_METERS = 60  # cruzamentos mais próximos que isto não cortam
MAX_METERS = 250


def crossings(roads) -> set[int]:
    """Nós usados por mais de uma via (ou duas vezes pela mesma)."""
    uses = Counter(node for road in roads for node in road["nos"])
    return {node for node, count in uses.items() if count > 1}


def _lengths(points) -> list[float]:
    return [regras.meters(a, b) for a, b in zip(points, points[1:])]


def _cut_long(points) -> list[list]:
    """Divide uma linha em partes iguais de até `MAX_METERS`."""
    lengths = _lengths(points)
    total = sum(lengths)
    count = max(1, math.ceil(total / MAX_METERS))
    if count == 1:
        return [points]
    parts, current, walked, target = [], [points[0]], 0.0, total / count
    for (a, b), length in zip(zip(points, points[1:]), lengths):
        while len(parts) < count - 1 and walked + length >= target:
            share = (target - walked) / length if length else 0
            middle = (a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share)
            parts.append([*current, middle])
            current = [middle]
            target += total / count
        current.append(b)
        walked += length
    parts.append(current)
    return parts


def split(road, junctions) -> list[tuple[str, list]]:
    """Trechos de uma via, cada um com um sufixo estável: índice do nó inicial e parte."""
    points, nodes = road["pontos"], road["nos"]
    lengths = _lengths(points)
    after = [sum(lengths[i:]) for i in range(len(points))]
    pieces, start, walked = [], 0, 0.0
    for i in range(1, len(points) - 1):
        walked += lengths[i - 1]
        if nodes[i] in junctions and walked >= MIN_METERS and after[i] >= MIN_METERS:
            pieces.append((start, points[start : i + 1]))
            start, walked = i, 0.0
    pieces.append((start, points[start:]))
    return [
        (f"{index}.{part}", line)
        for index, piece in pieces
        for part, line in enumerate(_cut_long(piece))
    ]


def middle(line) -> tuple[float, float]:
    """Ponto na metade do comprimento."""
    lengths = _lengths(line)
    half = sum(lengths) / 2
    for (a, b), length in zip(zip(line, line[1:]), lengths):
        if length and half <= length:
            share = half / length
            return a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share
        half -= length
    return line[0]


def segments(code: str, roads, inside) -> list[dict]:
    """Trechos das vias com nome cujo meio cai no município.

    `inside(lons, lats)` devolve quais pontos estão dentro do limite oficial.
    """
    junctions = crossings(roads)
    found = []
    for road in sorted(roads, key=lambda road: road["id"]):
        name = regras.clean_name(road["tags"].get("name"))
        kind = CLASSES.get(road["tags"].get("highway"))
        if name is None or kind is None:
            continue
        for suffix, line in split(road, junctions):
            rounded = [[round(lon, 7), round(lat, 7)] for lon, lat in line]
            if len({tuple(point) for point in rounded}) < 2:
                continue
            found.append(
                {"id": f"osm-{code}-w{road['id']}-{suffix}", "nome": name, "classe": kind, "linha": rounded}
            )
    if not found:
        return []
    centers = [middle(segment["linha"]) for segment in found]
    keep = inside([p[0] for p in centers], [p[1] for p in centers])
    return [segment for segment, ok in zip(found, keep) if ok]

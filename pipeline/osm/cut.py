"""Recorte de um `.osm.pbf` por polígono com pyosmium.

O osmium-tool não tem binário oficial para Windows; isto equivale a
`osmium extract --strategy smart`:
- nós dentro do polígono;
- vias com algum nó dentro, completas (com os nós de fora);
- relações que citam esses nós ou vias, e as relações que as contêm;
- relações multipolígono completas (água e áreas verdes não ficam abertas na borda).
"""

from pathlib import Path

import numpy as np
import osmium
import shapely
from shapely.geometry.base import BaseGeometry

from lib.cache import atomic_path

BATCH = 500_000
RELATION_DEPTH = 10


def _nodes_inside(source: str, area: BaseGeometry):
    """IDs dos nós dentro da área, em lotes."""
    min_x, min_y, max_x, max_y = area.bounds
    shapely.prepare(area)
    ids, xs, ys = [], [], []

    def inside():
        mask = shapely.contains_xy(area, np.array(xs), np.array(ys))
        return np.array(ids, dtype=np.int64)[mask].tolist()

    for node in osmium.FileProcessor(source, osmium.osm.NODE):
        location = node.location
        x = location.lon
        # A caixa descarta quase o Brasil inteiro antes do teste exato.
        if min_x <= x <= max_x:
            y = location.lat
            if min_y <= y <= max_y:
                ids.append(node.id)
                xs.append(x)
                ys.append(y)
                if len(ids) == BATCH:
                    yield inside()
                    ids, xs, ys = [], [], []
    if ids:
        yield inside()


def _select(source: str, area: BaseGeometry) -> osmium.IdTracker:
    """Tudo o que precisa ser escrito no recorte."""
    selected = osmium.IdTracker()  # o que toca a área
    needed = osmium.IdTracker()  # o que toca a área mais as referências que a completam
    for batch in _nodes_inside(source, area):
        for node_id in batch:
            selected.add_node(node_id)
            needed.add_node(node_id)
    selected.complete_forward_references(source, relation_depth=RELATION_DEPTH)

    outer_ways = set()
    ways_and_relations = osmium.FileProcessor(source, osmium.osm.WAY | osmium.osm.RELATION)
    for obj in ways_and_relations.with_filter(selected.id_filter()):
        if obj.is_way():
            needed.add_way(obj.id)
            needed.add_references(obj)
            continue
        needed.add_relation(obj.id)
        if obj.tags.get("type") == "multipolygon":
            for member in obj.members:
                if member.type == "w":
                    outer_ways.add(member.ref)
                elif member.type == "n":
                    needed.add_node(member.ref)

    if outer_ways:
        ways = osmium.FileProcessor(source, osmium.osm.WAY)
        for way in ways.with_filter(osmium.filter.IdFilter(outer_ways)):
            needed.add_way(way.id)
            needed.add_references(way)
    return needed


def cut(source: Path, area: BaseGeometry, dest: Path) -> dict[str, int]:
    """Grava em `dest` o recorte de `source` por `area` e devolve a contagem de objetos."""
    source = str(source)
    needed = _select(source, area)

    reader = osmium.io.Reader(source, osmium.osm.NOTHING)
    try:
        timestamp = reader.header().get("osmosis_replication_timestamp", "")
    finally:
        reader.close()
    header = osmium.io.Header()
    header.add_box(osmium.osm.Box(*area.bounds))  # o Planetiler usa como limite
    header.set("generator", "imobiliary-pipeline")
    header.set("sorting", "Type_then_ID")
    if timestamp:
        header.set("osmosis_replication_timestamp", timestamp)

    counts = {"nodes": 0, "ways": 0, "relations": 0}
    with atomic_path(dest) as tmp:
        with osmium.SimpleWriter(str(tmp), header=header, overwrite=True) as writer:
            for obj in osmium.FileProcessor(source).with_filter(needed.id_filter()):
                counts["nodes" if obj.is_node() else "ways" if obj.is_way() else "relations"] += 1
                writer.add(obj)
    return counts

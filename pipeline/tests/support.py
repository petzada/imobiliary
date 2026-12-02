"""Cache temporário, rede bloqueada e um mapa OSM minúsculo."""

import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import osmium
import requests
from osmium.osm.mutable import Node, Relation, Way
from shapely.geometry import box

# Dois "municípios" vizinhos de ~1 km perto de Santo André.
WEST_TOWN = box(-46.54, -23.66, -46.53, -23.65)
EAST_TOWN = box(-46.50, -23.66, -46.49, -23.65)

NODES = {
    1: (-46.535, -23.655),  # dentro do oeste
    2: (-46.536, -23.655),  # dentro do oeste
    3: (-46.300, -23.655),  # longe de tudo, mas completa a via 10
    4: (-46.200, -23.900),  # longe
    5: (-46.201, -23.900),  # longe
    6: (-46.202, -23.900),  # longe, anel externo do multipolígono
    7: (-46.495, -23.655),  # dentro do leste
    8: (-46.100, -23.900),  # longe, citado só por relação comum
}


class CacheTestCase(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.patch(mock.patch.dict(os.environ, {"PIPELINE_CACHE": str(self.folder / "cache")}))
        # Qualquer acesso à rede num teste é um erro.
        self.patch(
            mock.patch.object(requests.Session, "request", side_effect=AssertionError("sem rede"))
        )

    def patch(self, patcher):
        value = patcher.start()
        self.addCleanup(patcher.stop)
        return value


def write_map(path: Path, extra_nodes=()) -> Path:
    nodes = {**NODES, **dict(extra_nodes)}
    header = osmium.io.Header()
    header.set("osmosis_replication_timestamp", "2026-12-01T00:00:00Z")
    with osmium.SimpleWriter(str(path), header=header, overwrite=True) as writer:
        for node_id, location in sorted(nodes.items()):
            writer.add_node(Node(id=node_id, location=location))
        writer.add_way(Way(id=10, nodes=[1, 3], tags={"highway": "residential"}))
        writer.add_way(Way(id=11, nodes=[4, 5]))  # fora
        writer.add_way(Way(id=12, nodes=[2, 1]))  # anel interno do multipolígono
        writer.add_way(Way(id=13, nodes=[6, 4]))  # anel externo, todo fora
        writer.add_way(Way(id=14, nodes=[7, 6]))  # toca o leste
        writer.add_relation(
            Relation(
                id=20,
                members=[("w", 12, "inner"), ("w", 13, "outer")],
                tags={"type": "multipolygon", "natural": "water"},
            )
        )
        writer.add_relation(
            Relation(id=21, members=[("w", 10, ""), ("n", 8, "")], tags={"type": "route"})
        )
        writer.add_relation(Relation(id=22, members=[("w", 11, "")], tags={"type": "route"}))
        writer.add_relation(Relation(id=23, members=[("r", 21, "")], tags={"type": "route_master"}))
    return path


def ids(path: Path) -> dict[str, list[int]]:
    found = {"n": [], "w": [], "r": []}
    for obj in osmium.FileProcessor(str(path)):
        found["n" if obj.is_node() else "w" if obj.is_way() else "r"].append(obj.id)
    return found

"""Lê do recorte OSM (E04-01), numa passada só, o que o entorno usa."""

from dataclasses import dataclass, field
from pathlib import Path

import osmium
import shapely

from entorno import regras

PLACES = ("suburb", "neighbourhood", "quarter")
GREEN = {
    ("leisure", "park"): "parque",
    ("leisure", "garden"): "parque",
    ("natural", "wood"): "mata",
    ("landuse", "forest"): "mata",
    ("landuse", "grass"): "gramado",
    ("landuse", "recreation_ground"): "gramado",
    ("landuse", "village_green"): "gramado",
}
# Vias por onde passa veículo: recebem trechos, cruzamentos e afastam as árvores da pista.
CARRIAGEWAYS = frozenset(
    "motorway motorway_link trunk trunk_link primary primary_link secondary secondary_link "
    "tertiary tertiary_link unclassified residential living_street road service pedestrian".split()
)


@dataclass
class Extract:
    pois: list = field(default_factory=list)  # categoria, nome, lon, lat, id, ordem
    places: list = field(default_factory=list)  # nome, lon, lat, id, ordem, geom
    roads: list = field(default_factory=list)  # id, tags, nos, pontos [(lon, lat)]
    rails: list = field(default_factory=list)  # linhas [(lon, lat)]
    trees: list = field(default_factory=list)  # (id do nó, lon, lat)
    green: dict = field(default_factory=dict)  # tipo -> polígonos
    water: list = field(default_factory=list)  # polígonos


def _osm_id(obj) -> str:
    """Id estável do objeto: `n123`, `w456` ou `r789`."""
    if obj.is_area():
        return f"{'w' if obj.from_way() else 'r'}{obj.orig_id()}"
    return f"n{obj.id}"


def _point_record(found: Extract, obj, lon: float, lat: float, area, osm_id: str) -> None:
    """Ponto de interesse e bairro, vindos de um nó ou de uma área."""
    name = regras.clean_name(obj.tags.get("name"))
    if name is None:
        return
    # Área (contorno mapeado) vale mais que um nó solto com a mesma precedência.
    order = 0 if area is not None else 1
    kind = regras.category(obj.tags)
    if kind:
        found.pois.append(
            {"id": f"osm-{osm_id}", "categoria": kind[0], "nome": name, "lon": lon, "lat": lat,
             "ordem": (kind[1], order, osm_id)}
        )
    if obj.tags.get("place") in PLACES:
        found.places.append(
            {"id": osm_id, "nome": name, "lon": lon, "lat": lat, "geom": area, "ordem": (order, osm_id)}
        )


def _area(found: Extract, factory, obj) -> None:
    green = next((kind for (key, value), kind in GREEN.items() if obj.tags.get(key) == value), None)
    water = obj.tags.get("natural") == "water" or obj.tags.get("waterway") == "riverbank"
    wanted = green or water or obj.tags.get("place") in PLACES or regras.category(obj.tags)
    if not wanted:
        return
    try:
        shape = shapely.from_wkb(bytes.fromhex(factory.create_multipolygon(obj)))
    except RuntimeError:  # anel aberto ou inválido na fonte
        return
    shape = shapely.make_valid(shape)
    polygons = [p for p in shapely.get_parts(shape) if p.geom_type in ("Polygon", "MultiPolygon")]
    if not polygons:
        return
    shape = shapely.union_all(polygons)
    if green:
        found.green.setdefault(green, []).append(shape)
    if water:
        found.water.append(shape)
    inside = shapely.point_on_surface(shape)
    _point_record(found, obj, inside.x, inside.y, shape, _osm_id(obj))


def _way(found: Extract, obj) -> None:
    highway, railway = obj.tags.get("highway"), obj.tags.get("railway")
    if highway not in CARRIAGEWAYS and railway != "rail":
        return
    if obj.tags.get("area") == "yes":
        return
    nodes = [(node.ref, node.lon, node.lat) for node in obj.nodes if node.location.valid()]
    if len(nodes) < 2:
        return
    points = [(lon, lat) for _, lon, lat in nodes]
    if railway == "rail":
        found.rails.append(points)
        return
    tags = {tag.k: tag.v for tag in obj.tags}
    found.roads.append({"id": obj.id, "tags": tags, "nos": [ref for ref, _, _ in nodes], "pontos": points})


def read(path: Path) -> Extract:
    found = Extract()
    factory = osmium.geom.WKBFactory()
    processor = osmium.FileProcessor(str(path)).with_areas().with_filter(osmium.filter.EmptyTagFilter())
    for obj in processor:
        if obj.is_node():
            if obj.tags.get("natural") == "tree":
                found.trees.append((obj.id, obj.lon, obj.lat))
            _point_record(found, obj, obj.lon, obj.lat, None, _osm_id(obj))
        elif obj.is_way():
            _way(found, obj)
        elif obj.is_area():
            _area(found, factory, obj)
    return found

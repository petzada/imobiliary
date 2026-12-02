"""Árvores para a camada de imersão (PRD §9.4 e §9.8): as do OSM mais amostras.

Amostras: grade com sorteio nas áreas verdes e posições ao longo das calçadas das ruas
residenciais e terciárias. Todo sorteio sai da posição ou do id da via, nunca de um gerador com
estado: a mesma árvore nasce igual em cada execução e em pacotes vizinhos.
"""

import math

import numpy as np
import shapely

from entorno import leitura

SPECIES = ("sibipiruna", "ipe", "quaresmeira", "tipuana", "palmeira")
SPECIES_SHARE = (0.30, 0.20, 0.20, 0.20, 0.10)
SIZES = ("pequeno", "medio", "grande")
SIZE_SHARE = (0.35, 0.45, 0.20)

# Lado da célula da grade em metros (uma árvore sorteada por célula) por tipo de área verde.
GREEN_SPACING = {"parque": 12.0, "mata": 18.0, "gramado": 28.0}
# Mata fechada longe de rua não aparece perto de imóvel nenhum: só a que margeia as vias.
FOREST_REACH_METERS = 150.0
# (classes de via) -> distância do eixo até a árvore na calçada.
SIDEWALK = {"residential": 4.8, "unclassified": 4.8, "living_street": 4.5, "tertiary": 6.5}
SIDEWALK_STEP = 16.0
SIDEWALK_SHARE = 0.4  # fração das posições que tem árvore
CLEARANCE_ROAD = 3.2  # nenhuma amostra na pista
CLEARANCE_RAIL = 3.0

EARTH = 6378137.0


def mix(*parts) -> np.ndarray:
    """SplitMix64 sobre inteiros: o sorteio estável de cada árvore."""
    state = np.zeros(np.broadcast(*parts).shape, dtype=np.uint64)
    with np.errstate(over="ignore"):
        for part in parts:
            state = state + np.asarray(part, dtype=np.int64).astype(np.uint64) + np.uint64(0x9E3779B97F4A7C15)
            state = (state ^ (state >> np.uint64(30))) * np.uint64(0xBF58476D1CE4E5B9)
            state = (state ^ (state >> np.uint64(27))) * np.uint64(0x94D049BB133111EB)
            state = state ^ (state >> np.uint64(31))
    return state


def uniform(state: np.ndarray, salt: int) -> np.ndarray:
    """Número em [0, 1) tirado do sorteio."""
    return (mix(state.astype(np.int64), np.full(state.shape, salt)) >> np.uint64(11)) / 2.0**53


def mercator(lon, lat):
    """EPSG:3857, a grade fixa das amostras (a mesma em qualquer município)."""
    return EARTH * np.radians(lon), EARTH * np.arcsinh(np.tan(np.radians(lat)))


def geographic(x, y):
    return np.degrees(x / EARTH), np.degrees(np.arctan(np.sinh(y / EARTH)))


class Plane:
    """Metros locais em torno da latitude do município, para distâncias e afastamentos."""

    def __init__(self, latitude: float):
        self.kx = 111_320 * math.cos(math.radians(latitude))
        self.ky = 110_574

    def points(self, lon, lat):
        return shapely.points(np.asarray(lon) * self.kx, np.asarray(lat) * self.ky)

    def shapes(self, geometries):
        return shapely.transform(geometries, lambda xy: xy * (self.kx, self.ky))


def grid_samples(area, spacing: float, salt: int):
    """Um ponto sorteado em cada célula da grade cujo sorteio cai dentro da área."""
    shapely.prepare(area)
    found_x, found_y, found_state = [], [], []
    # Por polígono, para não varrer o retângulo de um conjunto espalhado.
    for part in shapely.get_parts(area):
        west, south, east, north = part.bounds
        x0, y0 = mercator(west, south)
        x1, y1 = mercator(east, north)
        columns = np.arange(math.floor(x0 / spacing), math.floor(x1 / spacing) + 1)
        rows = np.arange(math.floor(y0 / spacing), math.floor(y1 / spacing) + 1)
        i, j = (values.ravel() for values in np.meshgrid(columns, rows))
        state = mix(i, j, np.full(i.shape, salt))
        lon, lat = geographic((i + uniform(state, 1)) * spacing, (j + uniform(state, 2)) * spacing)
        shapely.prepare(part)
        keep = shapely.contains_xy(part, lon, lat)
        found_x.append(lon[keep])
        found_y.append(lat[keep])
        found_state.append(state[keep])
    if not found_x:
        return np.empty(0), np.empty(0), np.empty(0, dtype=np.uint64)
    return np.concatenate(found_x), np.concatenate(found_y), np.concatenate(found_state)


def green_samples(green: dict, window):
    """Amostras das áreas verdes dentro de `window`; onde elas se sobrepõem, vale a primeira."""
    taken = shapely.Polygon()
    samples = {}
    for salt, (kind, spacing) in enumerate(GREEN_SPACING.items(), 1):
        if kind not in green:
            continue
        area = shapely.intersection(shapely.union_all(green[kind]), window)
        free = shapely.difference(area, taken)
        taken = shapely.union(taken, area)
        if not free.is_empty:
            samples[kind] = grid_samples(free, spacing, salt)
    return samples


def sidewalk_samples(roads, plane: Plane):
    """Posições dos dois lados das ruas arborizáveis, a cada `SIDEWALK_STEP` metros."""
    lons, lats, states = [], [], []
    for road in sorted(roads, key=lambda road: road["id"]):
        tags = road["tags"]
        offset = SIDEWALK.get(tags.get("highway"))
        if offset is None or tags.get("tunnel", "no") != "no" or tags.get("bridge", "no") != "no":
            continue
        xy = np.asarray(road["pontos"]) * (plane.kx, plane.ky)
        steps = np.diff(xy, axis=0)
        lengths = np.hypot(steps[:, 0], steps[:, 1])
        along = np.concatenate([[0.0], np.cumsum(lengths)])
        count = int(along[-1] // SIDEWALK_STEP)
        if count == 0:
            continue
        index = np.repeat(np.arange(count), 2)
        side = np.tile([-1, 1], count)
        state = mix(np.full(index.shape, road["id"]), index, side)
        keep = uniform(state, 3) < SIDEWALK_SHARE
        index, side, state = index[keep], side[keep], state[keep]
        at = np.clip((index + 0.5) * SIDEWALK_STEP + (uniform(state, 4) - 0.5) * 6, 0, along[-1])
        segment = np.clip(np.searchsorted(along, at, side="right") - 1, 0, len(lengths) - 1)
        length = np.where(lengths[segment] > 0, lengths[segment], 1)
        direction = steps[segment] / length[:, None]
        base = xy[segment] + direction * (at - along[segment])[:, None]
        normal = np.column_stack([-direction[:, 1], direction[:, 0]])
        place = base + normal * (side * offset)[:, None]
        lons.append(place[:, 0] / plane.kx)
        lats.append(place[:, 1] / plane.ky)
        states.append(state)
    if not lons:
        return np.empty(0), np.empty(0), np.empty(0, dtype=np.uint64)
    return np.concatenate(lons), np.concatenate(lats), np.concatenate(states)


def hits(tree: shapely.STRtree | None, points, distance: float | None = None) -> np.ndarray:
    """Quais pontos tocam (ou estão a `distance` de) alguma geometria da árvore de busca."""
    found = np.zeros(len(points), dtype=bool)
    if tree is None or not len(points):
        return found
    if distance is None:
        found[tree.query(points, predicate="intersects")[0]] = True
    else:
        found[tree.query(points, predicate="dwithin", distance=distance)[0]] = True
    return found


def _index(geometries) -> shapely.STRtree | None:
    return shapely.STRtree(geometries) if len(geometries) else None


def _attributes(state: np.ndarray):
    def pick(names, shares, salt):
        chosen = np.searchsorted(np.cumsum(shares), uniform(state, salt), side="right")
        return np.asarray(names, dtype=object)[np.minimum(chosen, len(names) - 1)]

    return pick(SPECIES, SPECIES_SHARE, 5), pick(SIZES, SIZE_SHARE, 6)


def plant(found: leitura.Extract, buildings, window) -> dict[str, np.ndarray]:
    """Todas as árvores dentro de `window`, com a origem de cada uma.

    `buildings` são os contornos dos prédios: nenhuma amostra cai sobre eles, na água, na pista
    ou nos trilhos. As árvores mapeadas no OSM ficam onde estão.
    """
    plane = Plane(window.centroid.y)
    roads = [shapely.LineString(road["pontos"]) for road in found.roads]
    road_index = _index(plane.shapes(roads)) if roads else None
    rail_index = _index(plane.shapes([shapely.LineString(line) for line in found.rails])) if found.rails else None
    building_index = _index(plane.shapes(buildings)) if len(buildings) else None
    water_index = _index(plane.shapes(found.water)) if found.water else None

    candidates = []
    for kind, (lon, lat, state) in green_samples(found.green, window).items():
        if kind == "mata":
            near = hits(road_index, plane.points(lon, lat), FOREST_REACH_METERS)
            lon, lat, state = lon[near], lat[near], state[near]
        candidates.append(("area_verde", lon, lat, state))
    candidates.append(("calcada", *sidewalk_samples(found.roads, plane)))

    columns = {"lon": [], "lat": [], "state": [], "origem": []}

    def add(origin, lon, lat, state):
        columns["lon"].append(lon)
        columns["lat"].append(lat)
        columns["state"].append(state)
        columns["origem"].append(np.full(len(lon), origin, dtype=object))

    if found.trees:
        ids, lon, lat = (np.asarray(values) for values in zip(*found.trees))
        add("osm", lon, lat, mix(ids, np.zeros(len(ids), dtype=np.int64)))
    for origin, lon, lat, state in candidates:
        points = plane.points(lon, lat)
        blocked = (
            hits(building_index, points)
            | hits(water_index, points)
            | hits(road_index, points, CLEARANCE_ROAD)
            | hits(rail_index, points, CLEARANCE_RAIL)
        )
        add(origin, lon[~blocked], lat[~blocked], state[~blocked])

    merged = {name: np.concatenate(values) for name, values in columns.items()}
    shapely.prepare(window)
    keep = shapely.contains_xy(window, merged["lon"], merged["lat"])
    merged = {name: values[keep] for name, values in merged.items()}
    species, sizes = _attributes(merged["state"])
    return {
        # 52 bits: id estável da feição, inteiro seguro no JavaScript.
        "id": (merged["state"] >> np.uint64(12)).astype(np.int64),
        "lon": merged["lon"],
        "lat": merged["lat"],
        "especie": species,
        "porte": sizes,
        "origem": merged["origem"],
    }

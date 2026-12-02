"""O que vira ponto de interesse (RF-31), bairro e trecho de rua, a partir das etiquetas do OSM."""

import math
import unicodedata

# Categorias do contrato (`NearbyCategory`), na ordem de importância dos rótulos.
CATEGORIES = ("estacao", "shopping", "parque", "saude", "escola", "mercado")
NAME_LIMIT = 160  # `Nearby.nome`

# Distância em metros dentro da qual o mesmo nome é o mesmo lugar (mapeado duas vezes no OSM).
SAME_PLACE_METERS = {"estacao": 300, "parque": 250, "saude": 200, "escola": 200, "mercado": 150, "shopping": 300}
# Estações a esta distância são uma só mesmo com nomes diferentes (plataforma, prédio, parada).
SAME_STATION_METERS = 120

EDUCATION = ("school", "kindergarten", "college", "university")
HEALTH_AMENITY = ("hospital", "clinic")
HEALTH_CARE = ("hospital", "clinic", "centre")


def clean_name(value) -> str | None:
    name = " ".join((value or "").split())[:NAME_LIMIT].strip()
    return name or None


def normalized(name: str) -> str:
    plain = unicodedata.normalize("NFKD", name)
    return "".join(c for c in plain if not unicodedata.combining(c)).casefold()


def category(tags) -> tuple[str, int] | None:
    """(categoria, precedência) de um objeto do OSM; menor precedência vence nas duplicatas."""
    if tags.get("disused") == "yes" or tags.get("abandoned") == "yes":
        return None
    if tags.get("railway") in ("station", "halt"):
        return None if tags.get("station") == "miniature" else ("estacao", 0)
    if tags.get("public_transport") == "station":
        return "estacao", 1
    if tags.get("amenity") == "bus_station":
        return "estacao", 2
    if tags.get("shop") == "mall":
        return "shopping", 0
    if tags.get("leisure") == "park":
        return None if tags.get("access") in ("private", "no") else ("parque", 0)
    if tags.get("amenity") in HEALTH_AMENITY or tags.get("healthcare") in HEALTH_CARE:
        return "saude", 0 if "hospital" in (tags.get("amenity"), tags.get("healthcare")) else 1
    if tags.get("amenity") in EDUCATION:
        return "escola", 0
    if tags.get("shop") == "supermarket" or tags.get("amenity") == "marketplace":
        return "mercado", 0
    return None


def meters(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Distância aproximada entre (lon, lat) próximos."""
    kx = 111_320 * math.cos(math.radians((a[1] + b[1]) / 2))
    return math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * 110_574)


def dedupe(records, same) -> list:
    """Mantém o primeiro de cada grupo repetido; `records` chega em ordem de preferência.

    `same(a, b)` diz se `b` repete `a`. A vizinhança é buscada numa grade de ~1 km.
    """
    kept, grid = [], {}
    for record in records:
        col, row = int(record["lon"] * 100), int(record["lat"] * 100)
        near = (
            other
            for dx in (-1, 0, 1)
            for dy in (-1, 0, 1)
            for other in grid.get((col + dx, row + dy), ())
        )
        if not any(same(other, record) for other in near):
            kept.append(record)
            grid.setdefault((col, row), []).append(record)
    return kept


def same_poi(a, b) -> bool:
    if a["categoria"] != b["categoria"]:
        return False
    distance = meters((a["lon"], a["lat"]), (b["lon"], b["lat"]))
    if a["categoria"] == "estacao" and distance <= SAME_STATION_METERS:
        return True
    return distance <= SAME_PLACE_METERS[a["categoria"]] and normalized(a["nome"]) == normalized(b["nome"])


def same_neighborhood(a, b) -> bool:
    return normalized(a["nome"]) == normalized(b["nome"]) and meters(
        (a["lon"], a["lat"]), (b["lon"], b["lat"])
    ) <= 1500

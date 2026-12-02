"""Regras de altura e de classe de cada prédio (PRD §9.2, D2). Funções puras."""

FLOOR_METERS = 3.1  # pavimento (PRD §9.8)
# Fora destes limites o valor é erro de cadastro e vale o passo seguinte.
HEIGHT_RANGE = (2.0, 500.0)
FLOORS_RANGE = (1, 150)

# Altura vinda destes conjuntos seria estimada por satélite, fora de escopo (D2). Os contornos
# deles continuam valendo.
SATELLITE_DATASETS = frozenset({"Google Open Buildings", "Microsoft ML Buildings"})

# Classes do contrato `BuildingClass` (packages/shared/src/contracts/map.ts).
CLASSES = ("casa", "predio", "comercial", "industrial", "outro")
_BY_OVERTURE_CLASS = {
    **dict.fromkeys(
        (
            "allotment_house", "bungalow", "cabin", "detached", "dwelling_house", "farm", "ger",
            "house", "houseboat", "hut", "semi", "semidetached_house", "static_caravan",
            "stilt_house", "terrace", "trullo",
        ),
        "casa",
    ),
    **dict.fromkeys(("apartments", "dormitory", "residential"), "predio"),
    **dict.fromkeys(("commercial", "hotel", "kiosk", "office", "retail", "supermarket"), "comercial"),
    **dict.fromkeys(("factory", "hangar", "industrial", "manufacture", "warehouse"), "industrial"),
}  # fmt: skip
GARAGES = frozenset({"carport", "garage", "garages"})

# Padrão por classe quando não há altura nem pavimentos. `outro` fica com a altura de casa.
DEFAULT_HEIGHT = {"casa": 6.0, "predio": 18.0, "comercial": 8.0, "industrial": 10.0, "outro": 6.0}
GARAGE_HEIGHT = 3.0

# Sem classe na fonte (a grande maioria no ABC): contorno pequeno e baixo é casa.
HOUSE_MAX_AREA_M2 = 300.0
TALL_METERS = 12.0  # a partir de 4 pavimentos


def trusted(value, dataset):
    """O atributo, ou `None` se veio de um conjunto estimado por satélite."""
    return None if dataset in SATELLITE_DATASETS else value


def real_height(height, floors) -> tuple[float | None, str]:
    """Altura com dado real e sua origem: `altura`, depois `pavimentos`; senão `padrao`."""
    if height is not None and HEIGHT_RANGE[0] <= height <= HEIGHT_RANGE[1]:
        return round(float(height), 1), "altura"
    if floors is not None and FLOORS_RANGE[0] <= floors <= FLOORS_RANGE[1]:
        return round(int(floors) * FLOOR_METERS, 1), "pavimentos"
    return None, "padrao"


def classify(overture_class, subtype, area_m2: float, meters: float | None) -> tuple[str, str]:
    """Classe normalizada e origem: `overture` (da fonte) ou `inferida` (contorno e altura)."""
    if overture_class:
        return _BY_OVERTURE_CLASS.get(overture_class, "outro"), "overture"
    if subtype in ("commercial", "industrial"):
        return ("comercial" if subtype == "commercial" else "industrial"), "overture"
    if subtype not in (None, "residential"):
        return "outro", "overture"
    if meters is not None and meters >= TALL_METERS:
        return "predio", "inferida"
    if area_m2 <= HOUSE_MAX_AREA_M2:
        return "casa", "inferida"
    return ("predio" if subtype == "residential" else "outro"), "inferida"


def default_height(overture_class, classe: str) -> float:
    return GARAGE_HEIGHT if overture_class in GARAGES else DEFAULT_HEIGHT[classe]


def describe(overture_class, subtype, area_m2: float, height, floors) -> tuple[str, str, float, str]:
    """`(class, classe_fonte, render_height, altura_fonte)` de um prédio."""
    meters, height_source = real_height(height, floors)
    classe, class_source = classify(overture_class, subtype, area_m2, meters)
    if meters is None:
        meters = default_height(overture_class, classe)
    return classe, class_source, meters, height_source

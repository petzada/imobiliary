"""Amostra de prédios com id por feição para o teste de `feature-state` (E05-01).

Os tiles do build m0 agrupam prédios por altura (não há feição por prédio), então a prova lê o
recorte OSM do cache e grava um GeoJSON só com as vias de prédio em volta do foco.

Uso: `node pipeline/python.mjs packages/map/prova/amostra.py`
(grava `prova/test-results/publico/amostra.geojson`, fora do git).
"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "pipeline"))

import osmium  # noqa: E402

from osm.extract import extract_path  # noqa: E402

CODE = "3547809"
# Meia janela em graus (~1,1 km) em volta do foco de `src/config.js`.
HALF = 0.01
OUT = Path(__file__).resolve().parent / "test-results" / "publico" / "amostra.geojson"


def focus() -> tuple[float, float]:
    text = (Path(__file__).resolve().parent / "src" / "config.js").read_text(encoding="utf-8")
    line = next(item for item in text.splitlines() if item.startswith("export const FOCO"))
    lng, lat = line.split("[")[1].split("]")[0].split(",")
    return float(lng), float(lat)


def height(tags) -> float:
    """Mesma regra do PRD §9.2: altura, senão pavimentos × 3,1 m, senão padrão."""
    for key, factor in (("height", 1.0), ("building:levels", 3.1)):
        try:
            return max(2.5, float(tags.get(key, "").replace(",", ".").split()[0]) * factor)
        except (ValueError, IndexError):
            pass
    return 6.0


class Buildings(osmium.SimpleHandler):
    def __init__(self, center):
        super().__init__()
        self.lng, self.lat = center
        self.features = []

    def way(self, way):
        if "building" not in way.tags or not way.is_closed() or len(way.nodes) < 4:
            return
        try:
            ring = [[round(n.lon, 7), round(n.lat, 7)] for n in way.nodes]
        except osmium.InvalidLocationError:
            return
        if abs(ring[0][0] - self.lng) > HALF or abs(ring[0][1] - self.lat) > HALF:
            return
        self.features.append(
            {
                "type": "Feature",
                "id": way.id,
                "properties": {"altura": round(height(way.tags), 1)},
                "geometry": {"type": "Polygon", "coordinates": [ring]},
            }
        )


def main() -> None:
    handler = Buildings(focus())
    handler.apply_file(str(extract_path(CODE)), locations=True)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(
        json.dumps({"type": "FeatureCollection", "features": handler.features}),
        encoding="utf-8",
    )
    print(f"{len(handler.features)} prédios em {OUT}")


if __name__ == "__main__":
    main()

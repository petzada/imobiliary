# Pipeline do mapa (E04)

Scripts locais (sem CI nem Docker; ver `docs/adr/0002-execucao-local.md`). PRD §9.2.

## Ambiente

```sh
uv venv pipeline/.venv --python 3.12
uv pip install --python pipeline/.venv -r pipeline/requirements.txt
```

Todo script roda por `node pipeline/python.mjs <argumentos do python>`, que acha o Python nesta
ordem: `PIPELINE_PYTHON` → `pipeline/.venv` deste checkout → `pipeline/.venv` do checkout
principal (as worktrees usam o mesmo ambiente).

## Cache

Downloads e saídas ficam em `PIPELINE_CACHE`; sem a variável, em `pipeline/.cache/` do checkout
principal, compartilhado entre worktrees e ignorado pelo git.

| Caminho no cache | Conteúdo |
|---|---|
| `geofabrik/brazil-latest.osm.pbf` (+ `.json`) | Extrato Brasil, baixado no máximo uma vez por mês (MD5 conferido, download retomável) |
| `ibge/{ibge}.geojson` | Limite oficial do município (API de malhas do IBGE, qualidade máxima) |
| `ibge/{ibge}.margem-2km.geojson` | Área de recorte: limite + 2 km |
| `ibge/{ibge}.json` | Nome, UF, bbox da área, fonte |
| `osm/{ibge}.osm.pbf` (+ `.json`) | Recorte OSM do município; o `.json` traz origem, contagens, tamanho e tempo |

## Recorte OSM (E04-01)

No Git Bash:

```sh
pipeline/osm/extract.sh 3547809            # um município
pipeline/osm/extract.sh --abc              # os 7 do ABC
```

No PowerShell: `node pipeline/python.mjs -m osm.extract --abc`.

- Idempotente: refaz um município só se a origem, a área ou o algoritmo mudarem (`--force` refaz).
- `--offline` usa o que está no cache, mesmo de um mês anterior; `--source arquivo.osm.pbf` troca a origem.
- Vários códigos numa chamada leem o extrato Brasil uma vez só: prefira em lote.
- O osmium-tool não tem binário oficial para Windows; `osm/cut.py` faz com pyosmium o equivalente a
  `osmium extract --strategy smart`. Os nós são indexados em C++ num temporário em `tmp/`
  (~5 GB para o Brasil, apagado ao final; se o processo for morto, apague à mão).
- O cabeçalho do recorte leva o bbox da área (o Planetiler usa como limite) e a data dos dados.

### Nos passos seguintes

```python
from ibge.municipios import ensure_municipality, load_geometry
from osm.extract import extract_path

town = ensure_municipality("3547809")      # nome, uf, bbox e caminhos
limit = load_geometry(town["boundary"])    # polígono oficial
area = load_geometry(town["area"])         # com a margem de 2 km
pbf = extract_path("3547809")
```

Atribuição exigida na tela: © OpenStreetMap contributors (ODbL). Limites: IBGE.

### Medições (2026-12-02, Windows 11, 16 GB; dados de 2026-12-01)

Extrato Brasil: 2,11 GB, cerca de 70 min de download a ~0,5 MB/s. Os 7 do ABC em lote, com o
extrato em cache: 162 a 208 s (118 a 150 s para a região, o resto para os 7 recortes), pico de
2,4 GB de memória no processo principal e ~5 GB de disco temporário. Total: 29 MB.

| Município | Código | Área com margem | `.osm.pbf` | Nós | Vias |
|---|---|---|---|---|---|
| Santo André | 3547809 | 397 km² | 9,7 MB | 1.112.421 | 176.284 |
| São Bernardo do Campo | 3548708 | 643 km² | 5,6 MB | 516.995 | 75.758 |
| São Caetano do Sul | 3548807 | 62 km² | 4,4 MB | 537.865 | 86.473 |
| Diadema | 3513801 | 103 km² | 2,4 MB | 207.433 | 32.076 |
| Mauá | 3529401 | 165 km² | 5,0 MB | 624.732 | 97.919 |
| Ribeirão Pires | 3543303 | 223 km² | 1,6 MB | 173.980 | 19.631 |
| Rio Grande da Serra | 3544103 | 115 km² | 0,7 MB | 83.919 | 7.070 |

Os limites sem margem somam 828,5 km² (PRD §9.1: ~830 km²).

## Testes

`pnpm --filter @imobiliary/pipeline test` (entra no `pnpm verify`). Só `unittest` com mapas
sintéticos: sem rede e sem dados baixados.

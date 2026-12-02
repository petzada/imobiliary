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

## Santo André para a prova técnica (E04-00)

Build manual e **descartável**: alimenta o E05-01 e sai quando o E04-07 publicar o ABC. Não
reaproveitar em produção.

```sh
node pipeline/python.mjs -m m0.build          # gera <cache>/m0/ (--offline, --force)
pnpm --filter @imobiliary/tiles r2:put <os quatro caminhos que o build imprime>
pnpm --filter @imobiliary/tiles dev           # noutro terminal
node pipeline/python.mjs -m m0.prove          # confere vetor e relevo pelo Worker
```

- Base e prédios: Planetiler 0.10.2 (última que roda em Java 21), jar das releases do GitHub
  conferido por SHA-256, perfil padrão OpenMapTiles, `-Xmx3g`. Os prédios saem do perfil num
  arquivo próprio (camada `building`, só os do OSM); a base não os repete.
- Relevo: PNGs Terrarium da AWS Terrain Tiles como vêm da fonte, z8–z14. No MapLibre:
  `{ type: 'raster-dem', url: '.../3547809-dem.2026-12-m0.json', encoding: 'terrarium', tileSize: 256 }`
  (o TileJSON não leva o `encoding`).
- Versão `AAAA-MM-m0` (mês dos dados do OSM). O `coverage.json` substitui o do R2 local. Para
  publicar de novo a mesma versão: `r2:put ... --substituir`.
- Fontes auxiliares do Planetiler (água, Natural Earth, eixos de lagos) ficam em
  `<cache>/planetiler/sources`; tiles de relevo, em `<cache>/terrarium`. Tamanhos e tempos por
  zoom: `<cache>/m0/medicoes.json`.

Medições (2026-12-02, mesma máquina, dados de 2026-12-01). Total do build: 211 s, dos quais a maior
parte da base é o primeiro download das fontes auxiliares (1,45 GB).

| Arquivo | Tamanho | Tempo | Tile z14: média / máximo |
|---|---|---|---|
| `3547809-base.2026-12-m0.pmtiles` (z0–14) | 3,5 MB | 162 s | 12,6 / 136 KB |
| `3547809-predios.2026-12-m0.pmtiles` (z13–14) | 1,8 MB | 21 s | 23 / 246 KB |
| `3547809-dem.2026-12-m0.pmtiles` (z8–14, 303 tiles) | 25,1 MB | 28 s | 101 / 125 KB |

Limites conhecidos, para quem mede a prova (E05-01):

- Os prédios são só os do OSM (12.415 vias dentro do limite) e, no perfil padrão, vêm agrupados em
  multipolígonos por altura: não há feição por prédio (isso é E04-02 e E04-04).
- O tile de relevo z14 passa do orçamento de 60 KB (PNG sem recompressão).
- A fonte de relevo tem pixels defeituosos isolados (até −1.541 m) em alguns tiles z14 do sul do
  município, ao sul de −23,73° de latitude. No centro, 773,7 m (protótipo: 773,5 m).

## Testes

`pnpm --filter @imobiliary/pipeline test` (entra no `pnpm verify`). Só `unittest` com mapas
sintéticos: sem rede e sem dados baixados.

# Pipeline do mapa (E04)

Scripts locais (sem CI nem Docker; ver `docs/adr/0002-execucao-local.md`). PRD §9.2.

## Build completo (E04-07)

```sh
pnpm mapa:rodar --abc --rotulo v0          # do recorte à publicação, com o tempo de cada passo
pnpm mapa:rodar --abc --offline --force    # refaz tudo só com os downloads em cache
pnpm mapa:rodar 3550308 --vizinhos 3547809,3548807   # um município novo, ao lado dos publicados
```

Encadeia recorte, prédios, relevo, entorno, carga no banco, tiles e publicação, parando no
primeiro erro; `--sem-banco` e `--sem-publicar` encurtam. O registro fica em
`<cache>/execucoes/`.

### v0 do ABC (2026-12-02, publicado no R2 local)

Os 7 municípios na versão `2026-12-v0` (dados do OSM de 2026-12-01, Overture 2026-11-18.0,
Copernicus GLO-30): qualidade provisória. Refeito inteiro a partir dos downloads em cache, em
Windows 11 com 16 GB e outros processos: **22 min** (1.333 s).

| Passo | Segundos |
|---|---|
| Recorte OSM | 216 |
| Prédios | 39 |
| Relevo | 319 |
| Entorno | 258 |
| Carga no banco | 4 |
| Tiles vetoriais | 483 |
| Publicação (28 arquivos) | 15 |

Fora da conta, os downloads da primeira vez: extrato Brasil (2,1 GB, cerca de 70 min a
0,5 MB/s), fontes do Planetiler e células do relevo (160 MB).

| Município | Base | Prédios | Relevo | Árvores | Total (MB) |
|---|---|---|---|---|---|
| Santo André | 1,5 | 20,1 | 13,4 | 2,5 | 37,5 |
| São Bernardo do Campo | 1,7 | 14,9 | 16,9 | 5,0 | 38,6 |
| São Caetano do Sul | 0,4 | 5,7 | 2,1 | 0,3 | 8,6 |
| Diadema | 0,6 | 11,0 | 3,5 | 0,7 | 15,9 |
| Mauá | 0,8 | 14,5 | 4,7 | 1,3 | 21,4 |
| Ribeirão Pires | 0,7 | 3,9 | 7,6 | 1,9 | 14,2 |
| Rio Grande da Serra | 0,3 | 1,1 | 3,9 | 0,8 | 6,1 |
| **ABC** | **6,2** | **71,4** | **52,2** | **12,5** | **142,3** |

Tiles vetoriais dentro do orçamento em todos os zooms (maior: 445,4 KB, prédios); relevo com média
de até 59,7 KB por zoom (orçamento 60). Conferido pelo Worker de tiles: os 28 arquivos respondem
com cache imutável; no MapLibre 6.20 (Chromium com WebGL por software) sem erro, com o
`feature-state` de um prédio achado pelo ID GERS
([ABC](../docs/revisoes/capturas/E04-07/mapa-v0--abc-z11.webp),
[Santo André](../docs/revisoes/capturas/E04-07/mapa-v0--santo-andre-foco.webp)).
`municipality_coverage` e o entorno estão no `neondb`; rollback para o build do E04-00 e volta ao
v0 conferidos.

No MapLibre, leia `/coverage.json` e monte as fontes de cada município pelos TileJSON
(`/{arquivo sem .pmtiles}.json`); o relevo leva `encoding: 'terrarium'` e `tileSize: 256`.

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

## Prédios Overture (E04-02)

```sh
pipeline/predios/extract.sh 3547809        # um município
pipeline/predios/extract.sh --abc          # os 7 do ABC
```

No PowerShell: `node pipeline/python.mjs -m predios.extract --abc`.

- O DuckDB lê o Parquet público do Overture no S3 (anônimo) pelo bbox da área, com 2 GB e 4
  threads. A extensão oficial `httpfs` é instalada em `<cache>/duckdb/` na primeira execução.
- Release: a mais recente do catálogo oficial (`--release` fixa outra; o S3 só guarda as recentes).
- Idempotente por release, área e versão das regras; `--force` refaz sobre o bruto já baixado;
  `--offline` não usa rede.

| Caminho no cache | Conteúdo |
|---|---|
| `overture/{release}/{ibge}.parquet` (+ `.json`) | Recorte bruto por bbox, como vem da fonte |
| `predios/{ibge}.parquet` | **GeoParquet 1.0 por município (entrada do E04-04)** |
| `predios/{ibge}.json` | Relatório de cobertura, `atribuicoes`, release, tamanho e tempo |

### Colunas de `predios/{ibge}.parquet`

| Coluna | Tipo | Conteúdo |
|---|---|---|
| `id` | texto | ID GERS do Overture: estável entre releases |
| `class` | texto | `casa`, `predio`, `comercial`, `industrial` ou `outro` (contrato `BuildingClass`) |
| `render_height` | número | Metros |
| `altura_fonte` | texto | `altura` (`height` da fonte), `pavimentos` (× 3,1 m) ou `padrao` (por classe) |
| `classe_fonte` | texto | `overture` ou `inferida` |
| `overture_class`, `overture_subtype`, `num_floors` | | Valores originais |
| `area_m2` | número | Área do contorno |
| `fonte_contorno` | texto | OpenStreetMap, Google Open Buildings, Microsoft ML Buildings… |
| `no_municipio` | booleano | Ponto interno dentro do limite oficial |
| `geometry`, `bbox` | | WKB em CRS84; contorno inteiro, sem corte na borda |

O arquivo cobre o limite + 2 km. **Ao juntar municípios vizinhos, filtre `no_municipio`** para não
desenhar o mesmo prédio em dois pacotes; os da margem servem quando o vizinho não é publicado.

### Regras (`predios/rules.py`)

- Altura: `height` entre 2 e 500 m → `num_floors` (1 a 150) × 3,1 m → padrão: casa 6, `predio`
  (apartamentos e `residential`) 18, comercial 8, industrial 10, garagem 3 e `outro` 6 m.
- Atributo fornecido por conjunto de satélite (Google, Microsoft) é ignorado (D2); os contornos ficam.
- Sem classe na fonte (a maioria no ABC): 12 m ou mais vira `predio`; senão, até 300 m² vira
  `casa` e o resto `outro`. Fica marcado como `inferida`.
- Prédios totalmente subterrâneos saem. Atribuições exigidas: campo `atribuicoes` do relatório.

### Cobertura do ABC (2026-12-02, release 2026-11-18.0)

Do zero (índice, recortes brutos e GeoParquet dos 7): 73 s, pico de 1,8 GB de memória. Saída:
174 MB; bruto em cache: 334 MB. IDs únicos entre os municípios com `no_municipio`.

| Município | Prédios no limite | Com a margem | `height` | Por pavimentos | Com dado real | MB |
|---|---|---|---|---|---|---|
| Santo André | 217.725 | 489.419 | 1,48% | 1,01% | 2,49% | 47,4 |
| São Bernardo do Campo | 202.229 | 432.561 | 0,09% | 0,39% | 0,48% | 39,1 |
| São Caetano do Sul | 43.484 | 192.002 | 0,64% | 2,95% | 3,59% | 19,6 |
| Diadema | 84.333 | 242.768 | 0,01% | 0,06% | 0,07% | 22,0 |
| Mauá | 129.016 | 307.854 | 0,12% | 2,91% | 3,03% | 29,5 |
| Ribeirão Pires | 51.238 | 143.303 | 0,02% | 0,02% | 0,04% | 13,0 |
| Rio Grande da Serra | 16.014 | 39.829 | 0,16% | 2,91% | 3,07% | 3,7 |
| **ABC** | **744.039** | **1.847.736** | 0,52% | 1,15% | **1,67%** | 174,2 |

Contornos no limite: 87% Google Open Buildings, 7% Microsoft, 6% OpenStreetMap. 95% dos prédios
viram `casa` inferida. Há erros do próprio OSM sem correção (ex.: 3 casas com mais de 25 m).

## Relevo (E04-03)

```sh
pipeline/relevo/build.sh 3547809           # um município
pipeline/relevo/build.sh --abc             # os 7 do ABC
```

No PowerShell: `node pipeline/python.mjs -m relevo.build --abc`.

### Fonte: Copernicus GLO-30, não o ANADEM (D26, tarefa P7)

Verificado em 2026-12-02:

| Onde | O que diz sobre a licença do ANADEM v1 |
|---|---|
| Páginas da UFRGS (apresentação e download) e `hge-iph.github.io/anadem` | Nenhuma licença; só "disponível gratuitamente" |
| Catálogo de metadados da ANA (fichas regionais) | "O acesso ao dado é livre", sem licença |
| OpenTopography (`OT.082025.4674.1`) | CC BY 4.0; o download em lote ali exige conta |

A P7 pede a confirmação na página da UFRGS, que não a dá. Os GeoTIFFs baixam sem conta de
`metadados.snirh.gov.br`, mas sem licença declarada. Por isso vale a reserva: **Copernicus GLO-30**,
anônimo no AWS Open Data, cuja [licença](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf)
permite uso, adaptação e distribuição. Ela exige dois textos, gravados no relatório e nos
metadados: o aviso de origem (`atribuicoes`) e a isenção de responsabilidade (`aviso`, para a
página legal). Para voltar ao ANADEM depois da P7: um módulo no lugar de `relevo/copernicus.py`
(as células dele são MGRS em UTM).

Diferença prática: o GLO-30 é modelo de **superfície**; prédios e copas elevam o terreno (o ANADEM
é o GLO-30 com a vegetação corrigida).

### Entrada e saída

| Caminho no cache | Conteúdo |
|---|---|
| `copernicus/tileList.txt`, `copernicus/*.tif` | Lista oficial e células de 1° (MD5 conferido), baixadas uma vez |
| `relevo/{ibge}-dem.pmtiles` | **Saída (entrada do E04-06)**: WebP sem perdas, Terrarium, 256 px, z8–z14 |
| `relevo/{ibge}-dem.json` | Fonte, `atribuicoes`, `aviso`, tamanhos por zoom, altitudes e tempo |

O E04-06 publica como `{ibge}-dem.{versao}.pmtiles`. No MapLibre:
`{ type: 'raster-dem', url: '.../{ibge}-dem.{versao}.json', encoding: 'terrarium', tileSize: 256 }`.

- Cobertura: os tiles inteiros que tocam o bbox da área (limite + 2 km). O cálculo depende só da
  fonte e do tile, então **tiles comuns a municípios vizinhos são idênticos**. O MapLibre aceita
  uma fonte de relevo por vez: o E05 pode atender cada tile com qualquer pacote que o tenha.
- `warp` do GDAL (via rasterio) para EPSG:3857: média até o z11, spline cúbica do z12 ao z14.
- Altitude arredondada para caber no orçamento: 1 m (z8–z9), 0,5 m (z10), 0,25 m (z11), 0,125 m
  (z12) e 0,0625 m (z13–z14).

### Medições do ABC (2026-12-02)

Os 7 em lote, com as células em cache: 4 a 6 min conforme a carga da máquina, pico de 0,36 GB.
Células baixadas: 7, 160 MB. Saída: 52 MB (1.179 tiles). Maior média por zoom: 59,7 KB (orçamento
de 60).

| Município | Tiles | MB | Tile médio | z14: média / máximo | Altitudes no z14 |
|---|---|---|---|---|---|
| Santo André | 303 | 13,4 | 44,3 KB | 40,4 / 53,4 KB | 3 a 1.178 m |
| São Bernardo do Campo | 395 | 16,9 | 42,8 KB | 39,1 / 49,5 KB | −11 a 990 m |
| São Caetano do Sul | 48 | 2,1 | 44,2 KB | 39,7 / 42,4 KB | 722 a 840 m |
| Diadema | 81 | 3,5 | 43,3 KB | 38,4 / 44,1 KB | 720 a 894 m |
| Mauá | 103 | 4,7 | 45,8 KB | 41,0 / 45,7 KB | 737 a 993 m |
| Ribeirão Pires | 168 | 7,6 | 45,5 KB | 41,3 / 47,9 KB | 67 a 1.102 m |
| Rio Grande da Serra | 81 | 3,9 | 47,8 KB | 42,8 / 47,9 KB | 67 a 1.102 m |

Conferido nos arquivos: 659 tiles repetidos entre municípios, todos idênticos; diferença média
entre pixels vizinhos no z14 igual dentro dos tiles e nas emendas (1,060 e 1,059 m); erro do
arredondamento no z14 de no máximo 0,031 m. As baixadas (até −11 m) são da Serra do Mar, junto a
Cubatão, e vêm da fonte.

## Entorno: pontos de interesse, ruas, bairros e árvores (E04-05)

```sh
pipeline/entorno/build.sh 3547809          # um município (--vizinhos ... se já publicados)
pipeline/entorno/build.sh --abc
pnpm db:load-geo <cache>/entorno/3547809-geo.json   # um ou mais arquivos (DATABASE_JOBS_URL)
```

Roda depois do recorte OSM e dos prédios, e **antes dos tiles vetoriais** (que levam os rótulos e
as árvores). Só dados do OSM.

| Caminho no cache | Conteúdo |
|---|---|
| `entorno/{ibge}-geo.json` | Carga do banco: pontos de interesse, trechos de rua e bairros, com a versão de cada um |
| `entorno/{ibge}-pois.parquet` | Rótulos (camada `poi_labels` da base) |
| `entorno/{ibge}-arvores.parquet` | Pontos das árvores |
| `entorno/{ibge}-entorno.json` | Contagens, versões, `atribuicoes` e tempo |

- **Pontos de interesse** (só com nome): estação (`railway=station|halt`, `public_transport=station`,
  terminal), escola (creche à universidade), saúde (hospital, clínica, centro de saúde; farmácia e
  consultório ficam fora), mercado (supermercado e mercado municipal), parque (`leisure=park` aberto)
  e shopping (`shop=mall`). O mesmo lugar mapeado duas vezes vira um. Área vira um ponto interno.
  Entram os de dentro do limite e os da margem que não sejam de outro município publicado.
- **Ruas**: vias com nome onde há endereço (de `trunk` a `service` e calçadão), cortadas nos
  cruzamentos e em no máximo 250 m, porque o nível "rua" publica o meio do trecho. Só as de dentro
  do limite.
- **Bairros**: `place=suburb|neighbourhood|quarter`, como área (`MULTIPOLYGON`) ou ponto.
- **Árvores**: `natural=tree`; uma por célula sorteada nas áreas verdes (parque 12 m, mata 18 m e só
  a até 150 m de uma via, gramado 28 m); calçadas das ruas residenciais e terciárias (cerca de 40% das
  posições a cada 16 m, dos dois lados). Nenhuma amostra sobre prédio, água, pista ou trilho. Sorteio
  pela posição: iguais a cada execução. Atributos: `especie` (sibipiruna, ipe, quaresmeira, tipuana,
  palmeira) e `porte` (pequeno, medio, grande); id numérico estável.
- **Versão**: `AAAA-MM` dos dados do OSM + resumo do conteúdo, uma por tabela; só muda se alguma
  linha mudar.
- **Carga**: com o papel de jobs, uma transação por município; troca só as linhas do pipeline (ids
  `osm-…`; as do seed ficam), emite `poi.updated` quando os pontos mudam de versão (sem fila local:
  `<cache>/filas/poi.updated.ndjson`; `--reemitir` repete um envio) e recalcula o nível "rua".

| Camada nova | Atributos |
|---|---|
| base: `poi_labels` (z12+ estação, z13+ shopping e parque, z14 o resto) | `class` (categorias do contrato), `name` |
| `{ibge}-arvores.pmtiles`: `trees` (z15, sem borda) | `especie`, `porte` |

### Medições do ABC (2026-12-02, dados de 2026-12-01)

Extração dos 7: 209 s. Carga no Neon (2.504 pontos de interesse, 44.269 trechos de rua, 699
bairros): 10 s; repetida, 1,4 s e sem mudança. Árvores: 885.230 (1.759 do OSM).

| Município | estação | shopping | parque | saúde | escola | mercado | Trechos de rua | Bairros | Árvores (OSM / áreas / calçadas) |
|---|---|---|---|---|---|---|---|---|---|
| Santo André | 14 | 9 | 328 | 96 | 242 | 98 | 12.692 | 190 | 325 / 123.853 / 52.947 |
| São Bernardo do Campo | 15 | 17 | 350 | 99 | 234 | 87 | 13.710 | 250 | 281 / 298.477 / 58.667 |
| São Caetano do Sul | 7 | 4 | 70 | 34 | 86 | 32 | 2.788 | 16 | 182 / 5.332 / 13.702 |
| Diadema | 5 | 7 | 103 | 37 | 131 | 27 | 4.750 | 64 | 862 / 22.734 / 27.283 |
| Mauá | 12 | 3 | 85 | 32 | 91 | 28 | 5.713 | 123 | 101 / 58.739 / 35.635 |
| Ribeirão Pires | 2 | 0 | 34 | 12 | 40 | 8 | 3.556 | 44 | 5 / 109.659 / 22.371 |
| Rio Grande da Serra | 1 | 0 | 6 | 7 | 6 | 5 | 1.060 | 12 | 3 / 46.649 / 7.423 |

Tiles com rótulos e árvores (base e árvores dos 7 refeitas em 339 s), todos dentro do orçamento:
árvores 12,5 MB, médio de 7 a 14 KB e máximo de 56,7 KB por tile; base 6,2 MB, máximo de 50,2 KB.

## Tiles vetoriais (E04-04)

```sh
pipeline/vetor/build.sh 3547809            # um município (--vizinhos 3548708,... se já publicados)
pipeline/vetor/build.sh --abc              # os 7 do ABC
```

No PowerShell: `node pipeline/python.mjs -m vetor.build --abc`. Antes: recorte OSM, prédios e
entorno.

- Planetiler 0.10.2 (última em Java 21; jar das releases do GitHub conferido por SHA-256), perfis
  próprios em `vetor/perfil/*.java`, rodados pelo lançador de arquivo único do Java. `-Xmx3g`,
  4 threads. O log de cada execução fica ao lado da saída (`.log`).
- Mar: polígonos do osmdata.openstreetmap.de (fonte padrão do Planetiler, baixada uma vez para
  `<cache>/planetiler/sources`); `--sem-mar` dispensa. No ABC não aparece mar.
- Idempotente por recorte, prédios, vizinhos, versão do Planetiler e texto do perfil.
- Orçamento (PRD §9.7 e §9.9): tile médio ≤ 150 KB em cada zoom e nenhum tile > 500 KB,
  comprimidos. Estourar não interrompe: o relatório marca `dentroDoOrcamento` e o log avisa.

| Caminho no cache | Conteúdo |
|---|---|
| `vetor/{ibge}-base.pmtiles` | z8–z14 |
| `vetor/{ibge}-predios.pmtiles` | z14–z15 |
| `vetor/{ibge}-arvores.pmtiles` | z15 (E04-05) |
| `vetor/{ibge}-vetor.json` | Tamanhos por zoom, orçamento, `atribuicoes`, release e vizinhos |

### Camadas (para o estilo, E05)

| Arquivo | Camada | Atributos |
|---|---|---|
| base | `roads` | `class` (motorway, trunk, primary, secondary, tertiary, residential, pedestrian, service, track, path), `name`, `link`, `bridge`, `tunnel` (booleanos, só quando verdadeiros) |
| base | `rail` | `class` (rail, subway, light_rail, monorail, tram, narrow_gauge), `bridge`, `tunnel` |
| base | `water` | áreas: `class` ocean, lake, river, reservoir; linhas: river, canal, stream (canalizados ficam fora) |
| base | `green` | `class` wood, park, grass |
| base | `landuse` | `class` residential, commercial, industrial, institutional, cemetery |
| base | `place_labels` | pontos: `class` (city, town, village, suburb, quarter, neighbourhood, hamlet), `name` |
| predios | `buildings` | `render_height` (m), `class` (`BuildingClass`); `id` (ID GERS) só no z15 |

**Id dos prédios.** Cada prédio é uma feição, com id numérico nos dois zooms:
`parseInt(gers.replaceAll('-', '').slice(-13), 16)` (52 bits, inteiro seguro). É ele que o
`feature-state` usa, sem `promoteId`; para destacar o prédio de um `buildingRef` (ID GERS), o
cliente faz a mesma conta. O texto `id` entra no z15 (que vale por sobrezoom dali em diante),
onde o seletor de local lê o `buildingRef`. No z14 ele não cabe: com ele, o tile mais denso do
ABC ia a 927 KB. Também no z14 saem os contornos com menos de 40 m² (menores que um pixel).

**Vizinhos.** O pacote leva os prédios de dentro do limite e os da margem que não estejam em outro
município publicado; onde duas margens se sobrepõem fora deles, fica no de menor código. Assim
nenhum prédio aparece em dois pacotes. A base cobre o recorte inteiro (limite + 2 km): no estilo,
desenhe os contornos de rua de todos os pacotes antes dos preenchimentos.

### Medições do ABC (2026-12-02)

Os 7 em lote levaram cerca de 10 min com a máquina ocupada (perto de 1 min por município, a maior
parte lendo os polígonos de mar). Base: 6 MB; prédios: 71 MB. Nenhum prédio repetido entre os
pacotes (1.078.838 no total, com a margem). KB = 1000 bytes, tiles comprimidos.

| Município | Base: MB / maior média por zoom / máximo | Prédios: MB | z14: média / máximo | z15: média / máximo |
|---|---|---|---|---|
| Santo André | 1,5 / 9,7 / 49,9 KB | 20,1 | 67,1 / 404,2 KB | 81,7 / 445,4 KB |
| São Bernardo do Campo | 1,7 / 8,2 / 44,5 KB | 14,9 | 26,6 / 244,9 KB | 31,0 / 265,3 KB |
| São Caetano do Sul | 0,4 / 12,0 / 24,3 KB | 5,7 | 93,1 / 279,1 KB | 107,4 / 351,9 KB |
| Diadema | 0,6 / 9,4 / 38,1 KB | 11,0 | 90,6 / 294,1 KB | 110,9 / 369,9 KB |
| Mauá | 0,8 / 11,6 / 39,4 KB | 14,5 | 96,2 / 396,2 KB | 103,0 / 368,3 KB |
| Ribeirão Pires | 0,7 / 9,0 / 25,8 KB | 3,9 | 21,2 / 135,2 KB | 23,7 / 121,9 KB |
| Rio Grande da Serra | 0,3 / 6,9 / 12,7 KB | 1,1 | 15,3 / 60,8 KB | 17,2 / 99,6 KB |

## Publicação versionada e cobertura (E04-06)

```sh
pnpm mapa publicar 3547809                 # um município
pnpm mapa publicar --abc --rotulo v0       # os 7
pnpm mapa publicar --brasil                # a base 2D do Brasil (E04-08)
pnpm mapa rollback                         # volta uma publicação (--para <id> escolhe)
pnpm mapa historico
pnpm mapa limpar --simular                 # o que passou dos 30 dias; sem --simular, apaga
pnpm mapa sincronizar                      # reaplica o coverage.json no ar em municipality_coverage
```

Opções: `--persist-to <pasta>` (padrão: o R2 local de `apps/tiles`) e `--sem-banco`. Publica o
que `vetor/` e `relevo/` deixaram no cache. Tudo local (ADR 0002): a nuvem entra como outra
implementação de `MapStore` (`publicacao/armazenamento.ts`).

- **Nomes:** `{ibge}-{base|predios|dem|arvores}.{versao}.pmtiles`, com `versao` = `AAAA-MM` dos
  dados do OSM (mais `-<rótulo>`; outro conteúdo no mesmo mês ganha `-r2`, `-r3`…). Um arquivo nunca
  é regravado (cache imutável) e conteúdo igual ao que está no ar não gera versão.
- **Troca atômica:** primeiro os arquivos, depois um único `put` condicional do `coverage.json` (se
  outra publicação passou na frente, falha sem perder nada). Quem já está navegando continua com o
  manifesto antigo e os arquivos dele; o novo aparece em até 60 s.
- **Municípios:** os pedidos substituem os de mesmo código; os outros continuam no manifesto.
- **Histórico** em `historico/` no mesmo bucket (o Worker não serve): é dele que sai o rollback,
  inclusive para um manifesto posto no ar por fora (o `r2:put` do E04-00).
- **Base do Brasil:** `brasil-base.{versao}.pmtiles` no campo `base` do manifesto; publicar
  municípios não mexe nela, e publicá-la não mexe neles.
- **Retenção:** arquivo fora do ar há mais de 30 dias (de pacote ou base antiga) pode ser apagado
  (`limpar`). Sem purge: os nomes são versionados.
- **`municipality_coverage`** acompanha o manifesto (papel de jobs); município que o rollback tira
  do ar fica `erro`. Se o banco falhar depois da troca, rode `sincronizar`.

## Base 2D do Brasil (E04-08)

Mapa fora da cobertura 3D (D32, RF-42, RF-94). Rodar uma vez por mês:

```sh
pipeline/vetor/brasil.sh                   # extrato do mês + build (--offline, --force, --sem-mar)
pnpm mapa publicar --brasil                # brasil-base.{versao}.pmtiles no campo `base`
```

No PowerShell: `node pipeline/python.mjs -m vetor.brasil`.

- Perfil próprio (`vetor/perfil/Brasil.java`): só ruas, água, verde e rótulos, z0–z14, sem prédios,
  relevo, ferrovia, uso do solo nem pontos de interesse. Camadas e classes iguais às da base
  municipal, para o mesmo estilo.
- Planetiler com `-Xmx3g`, 4 threads, temporários mapeados em disco e prioridade abaixo do normal.
  Pede 20 GB livres. Idempotente por extrato, perfil e versão do Planetiler.
- Mar: os mesmos polígonos do osmdata.openstreetmap.de do E04-04, já em cache.

| Caminho no cache | Conteúdo |
|---|---|
| `vetor/brasil-base.pmtiles` (+ `.log`) | Base do país |
| `vetor/brasil-base.json` | Tamanhos por zoom, orçamento, data dos dados, `atribuicoes` e tempo |

| Camada | Do zoom | Atributos |
|---|---|---|
| `roads` | motorway 4, trunk 5, primary 7, secondary 9, tertiary 10, acessos 11, residential 12, pedestrian 13, service, track e path 14 | `class`, `link`; `name` do z10 (rodovias) ao z14 (residenciais); `bridge`, `tunnel` do z13 |
| `water` | mar 0; lagos, represas e rios em área 4; rio em linha 8, canal 11, córrego 13 | `class` ocean, lake, river, reservoir, canal, stream |
| `green` | mata 6, parque 9, gramado 12 | `class` wood, park, grass |
| `place_labels` | country 2–5, state 4–8, city 4–7 (por população e capital), town 8–9, village e suburb 11, quarter 12, neighbourhood e hamlet 13 | `class`, `name` |

### Medições (2026-12-02, dados de 2026-12-01)

País inteiro em Windows 11, 16 GB (cerca de 4 GB livres, outros processos): **27 min** (1.600 s, dos
quais 20 min lendo o OSM), mais 1 min medindo os tiles. Pico do Java: 4,0 GB residentes (com as páginas
mapeadas), 2,5 GB privados; cerca de 8 GB de disco. Saída: **1,30 GB**, 4.047.721 tiles. Publicar no
R2 local: 2 min.

| Zoom | Tiles | Médio (KB) | Máximo (KB) |
|---|---|---|---|
| 0–3 | 9 | 0,2–0,4 | 0,6 |
| 4–6 | 108 | 1,2–2,1 | 11,7 |
| 7–9 | 4.503 | 1,9–2,7 | 40,4 |
| 10 | 12.999 | 1,5 | 54,1 |
| 11 | 50.679 | 0,9 | 37,1 |
| 12 | 199.529 | 0,8 | 59,9 |
| 13 | 779.330 | 0,4 | 31,5 |
| 14 | 3.000.564 | 0,3 | 41,8 |

Tudo dentro do orçamento (médio ≤ 150 KB, máximo ≤ 500 KB). Conferido pelo Worker de tiles
(TileJSON e tiles com cache imutável) e no MapLibre 6.20 com o estilo do E05-02
([Sudeste](../docs/revisoes/capturas/E04-08/base-brasil--sudeste-z7.webp),
[São Paulo, com o ABC por cima](../docs/revisoes/capturas/E04-08/base-brasil--sao-paulo-z10.webp),
[Goiânia](../docs/revisoes/capturas/E04-08/base-brasil--goiania-z14.webp)).

Limites conhecidos:

- Só há dados do extrato: o mar acaba no retângulo dele (74°O a 27,7°O, 35,5°S a 5,5°N), o que
  aparece na vista do país inteiro, e os países vizinhos ficam vazios.
- O estilo do E05-02 também pede `rail`, `landuse` e `poi_labels`: na base `br` o MapLibre avisa
  que a camada não existe (evento `error`, sem quebrar o mapa), e as ruas dele só começam no z8.

## Santo André para a prova técnica (E04-00)

Build manual e **descartável**, substituído no R2 local pelo v0 do ABC (E04-07); os arquivos dele
saem na limpeza de 30 dias. Não reaproveitar em produção.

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

`pnpm --filter @imobiliary/pipeline test` (entra no `pnpm verify`). `unittest` com mapas sintéticos,
sem rede e sem dados baixados (a prova dos perfis usa o jar do Planetiler em cache), e `vitest` para
a publicação: R2 local em pasta temporária, o Worker de tiles em `wrangler dev` e um banco
temporário no Neon (`DATABASE_URL`).

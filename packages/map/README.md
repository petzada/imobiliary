# `@imobiliary/map`

Mapa da vitrine, do painel e do admin (PRD §9, §10.5.4). O pacote recebe dados prontos: não chama
a API do app nem decide regra de negócio.

## `<MapView>`

```tsx
import { MapView, type MapViewRef } from '@imobiliary/map';

<MapView
  mode="vitrine"
  listings={cards}                 // ListingCard[] (só a visão pública)
  tilesUrl="http://127.0.0.1:8788" // Worker de tiles, sem barra no fim
  ref={ref}                        // MapViewRef
  onReady={...} onCamera={...} onCoverage={...} onUnsupported={...}
/>;
```

Propriedades do contrato (`MapViewProps`) mais:

| Propriedade          | Para quê                                                                            |
| -------------------- | ----------------------------------------------------------------------------------- |
| `tilesUrl`           | Origem do Worker de tiles (obrigatória)                                             |
| `transport`          | `xyz` (padrão, cada tile numa URL que o navegador guarda) ou `pmtiles` (HTTP range) |
| `onCoverage`         | `{ cobertos, semCobertura, base2d }`: municípios da carteira com e sem pacote 3D    |
| `className`, `style` | Caixa do mapa; o tamanho vem da tela (padrão: altura 100%)                          |

- **Carga tardia.** Importar o pacote traz só a casca (poucos KB). MapLibre, estilo e CSS vêm por
  `import()` quando o componente monta; `src/bundle.test.ts` cobra isso no build.
- **Só no navegador.** Nada acontece no SSR.
- **Sem WebGL 2:** `onUnsupported('sem_webgl2')`, sem baixar o mapa (RF-07). Falha na partida:
  `onUnsupported('falha_inicial')`.
- **Sem cobertura:** se nenhum município da carteira tem pacote e não há base do Brasil, o mapa não
  é montado; a tela mostra a lista e o aviso a partir de `onCoverage`.
- **`onReady`:** primeiro repouso do mapa (tudo o que está na vista desenhado).
- O app precisa servir o Worker do MapLibre como arquivo (o Vite resolve `?url`) e liberar
  `worker-src` na CSP.

### `ref` (`MapViewRef`)

`flyToListing(id)`, `fitPortfolio()`, `orbit()`, `setSunTime(date)`, `setQuality(perfil)` e a
extensão da imersão (E06). Chamadas antes de o mapa ficar pronto esperam na fila.

| Imersão                          |                                                                                                                                                                                     |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `registerImmersion(layer)`       | `layer.onAdd({ map, gl, buildings, trees })` e `layer.render(frame)` (o `CustomRenderMethodInput` do MapLibre), no mesmo contexto WebGL, abaixo dos rótulos. Devolve o cancelamento |
| `setFocusBuildings(ids, oculto)` | Esconde a extrusão por `feature-state` + `fill-extrusion-opacity` (ADR 0001). Número = id da feição no tile; texto = ID GERS (`buildingRef`)                                        |
| `getSunDirection()`              | Fixo até o E05-09                                                                                                                                                                   |
| `onQualityChange(fn)`            | Devolve o cancelamento                                                                                                                                                              |

`buildingFeatureId(gers)` faz a conta do E04-04: os 13 últimos dígitos hexadecimais do ID GERS.

A imersão não edita o estilo. Para desenhar o imóvel em destaque na própria malha, leia
`map.getFeatureState({ source, sourceLayer, id })`: `destaque`, `selecionado` e `altura` (m) são do
mapa; `foco` é o que `setFocusBuildings` grava.

## Imóveis no mapa

| Propriedade            | Efeito                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| `listings`             | Pins em fonte agrupada (50 px, até z16) no ponto publicado; preço curto, ou a situação quando vendido/alugado |
| `filters`              | Quem não passa fica esmaecido e sai da contagem do grupo                                                      |
| `selectedId`           | Um marcador HTML (o único) e, fora do nível exato, a área (400 m no aproximado, 100 m na rua)                 |
| `hoveredId`            | Destaca o pin, ou o grupo que o contém                                                                        |
| `onSelect(id \| null)` | Clique no pin; `null` no mapa vazio. O clique no grupo aproxima                                               |
| `onHover(id \| null)`  | Cursor sobre o pin                                                                                            |
| `spriteUrl`            | URL base do sprite de `@imobiliary/ui/pins`; o app serve os quatro arquivos em `/sprites` (padrão)            |

`matchesFilters(card, filters)` é a mesma regra para a lista.

### Destaque do imóvel exato (RF-24)

- **Só no nível exato.** Rua e aproximado nunca destacam prédio, mesmo que o objeto recebido traga
  um `buildingRef` (RNF-20).
- **Com prédio** (`buildingRef` = ID GERS do Overture): volume azul claro (o selecionado, um passo
  mais forte), contorno azul no chão e altura = `pavimentos` × 3,1 m; sem pavimentos, a do tile.
  Quem não passa no filtro volta ao normal, a não ser o selecionado.
- **Sem prédio** (sem `buildingRef`, ou um que não é ID do Overture): lote de 14 m marcado no
  ponto, a partir do z15. Um ID válido que não exista mais nos tiles não destaca nada.
- O marcador HTML do selecionado, no nível exato, fica logo abaixo do ponto para não tapar o
  volume.
- **Clique** no prédio destacado abre o imóvel (`onSelect`). Com relevo, a consulta de volumes do
  MapLibre 6.20 só acerta perto da base; o clique desce a coluna da tela até ela. O cursor e o
  `onHover` respondem só na base.
- O `buildingRef` dos imóveis de demonstração do `@imobiliary/shared` (`demo-…`) não existe nos
  tiles: lá eles aparecem como lote. Os prédios reais sob os dois exatos estão em
  `src/test/demo-buildings.ts`.

## Câmera

- **Abertura:** a carteira enquadrada (RF-02); com `selectedId`, já no imóvel, sem voo (RF-14).
- **Seleção:** mudar `selectedId` voa até o imóvel (RF-22), inclinado 58°, a 320 m (casa, sobrado,
  terreno) ou 400 m (apartamento, comercial); no aproximado, recua até a área caber (1,2 km).
- **`cameraPadding`** (`{ top, right, bottom, left }` em px): o que os painéis cobrem. Voo e
  enquadramento desviam, e o alvo não fica sob a ficha.
- **`flyToListing(id)`, `fitPortfolio()`, `orbit()`:** o `orbit` liga e desliga o giro em volta do
  selecionado; um gesto também o para (RF-34).
- **Limites:** cobertura publicada e carteira, com 0,1° de folga. O MapLibre levanta a câmera
  antes de ela entrar no relevo.
- **`prefers-reduced-motion`:** voo vira corte e o giro, um salto de 90° por pedido (RNF-41).

## Pacotes por município

O `coverage.json` (ADR 0003) decide as fontes: na vitrine, os municípios presentes na carteira; no
painel e no admin, todos. O relevo é uma fonte só, atendida tile a tile por qualquer pacote
publicado. Camadas dos tiles: `pipeline/README.md`. As árvores não entram no estilo; a imersão as
recebe em `trees()`.

## Estilo

"Maquete ao sol" (PRD §9.8): `src/style/maquete.ts` implementa `MapTheme` (`src/style/theme.ts`) e
é o único lugar com camadas; o motor não conhece cor nem camada.

- **Cores** em `src/style/palette.ts`: cada uma é um token de `@imobiliary/ui` ou um tom dele (a
  matiz do token, com claridade e saturação próprias). Chão e casas saem do laranja, verde do
  Evergreen, água e céu do azul. O teste confere os tokens com o `tokens.css`.
- **Rótulos:** nome da rua acompanhando a via (z14+), bairros e o entorno (um ponto colorido pela
  `class` do tile e o nome). Todo texto tem 4,5:1 ou mais sobre o halo e sobre qualquer superfície
  do mapa (RNF-41, `palette.test.ts`).
- **Celular** (perfis `leve` e `2d`): até o z16 só ruas principais, estação, parque e shopping;
  bairros miúdos do z15; sem sombreado do relevo, trilhas e dormentes (são camadas a mais a cada
  quadro). Entre perfis o tema só muda `minzoom` e `filter`.
- **Base do Brasil** (`br`): só as camadas que ela tem (ruas desde o z4, água, verde, lugares);
  país e estado em caixa alta espaçada, cidade em caixa normal.
- **Prédios:** quase brancos, casa em tom cerâmico suave, três tons vizinhos sorteados pelo id.
  O MapLibre não arredonda cantos de `fill-extrusion`; isso fica para a malha da imersão (E06).
- **Luz e céu:** `light` na direção do sol (fixa até o E05-09), névoa leve no horizonte e
  sombreado do relevo (`hillshade` sobre a mesma fonte do relevo, sem download a mais).

## Laboratório

```sh
pnpm --filter @imobiliary/tiles dev                 # Worker de tiles
node packages/map/lab/serve.mjs                     # página de laboratório, porta 8797
node tests/lab/medir.mjs http://127.0.0.1:8797/     # fps, tempo até interativo (§9.7)
node packages/map/lab/memory.mjs                    # 20× montar/desmontar
node packages/map/lab/listings.mjs                  # pins, hover, grupo, filtro (2.000 imóveis)
node packages/map/lab/camera.mjs                    # link direto, voo, giro, limites, relevo
node packages/map/lab/highlight.mjs                 # destaque nos 8 de demonstração, clique, lote
node packages/map/lab/estilo.mjs                    # capturas de referência do estilo
```

A página aceita `?n=2000` (imóveis de fixture), `imovel=a2`, `ficha=400`, `semPredio=1` (os
`buildingRef` como no seed), `quality=` e `transport=`.

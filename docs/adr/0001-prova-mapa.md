# ADR 0001 — Prova técnica do mapa (E05-01, gate do M0)

Data: 2026-12-02 · Estado: aceito (gate técnico; o E20-05 do M0 e o aparelho físico seguem pendentes)

## Decisão

**Seguir com o híbrido (MapLibre GL JS + camada three.js no foco, D1). O plano B da §18 não é acionado.**

| Critério do gate (§19.1) | Meta | Medido (substituto) | Situação |
|---|---|---|---|
| fps navegando, notebook (camada three.js ligada) | ≥ 50 | 53,9 a 59,6 em 6 séries | passou |
| fps navegando, celular (emulação, sem three.js, D8) | ≥ 30 | 49,5 a 55,3 em 3 séries | passou, **com ressalva**: a GPU não é reduzida |
| camada three.js sem tremor no relevo | sem tremor | erro p95 ≤ 0,2 px, máximo 0,26 px (zoom 15–19) | passou |

As demais metas da §9.7 medidas junto **não passaram por inteiro** (nenhuma meta foi mudada):

| Meta | Resultado |
|---|---|
| Tempo até interativo, celular ≤ 4,5 s | **Falhou com `pmtiles://`**: 5,0 e 5,1 s. Passou com tiles por `z/x/y`: 3,8 s |
| Tempo até interativo, notebook ≤ 3 s | Passou em 5 de 6 séries (1,5 a 2,8 s). Uma deu 7,0 s com a máquina quase sem memória livre |
| Imersão visível ≤ 1,5 s | **Não demonstrada**: 3,3 e 2,1 s nas duas séries válidas, ambas com a máquina carregada |
| Memória da aba, celular ≤ 300 MB | **Falhou**: 314 a 343 MB |
| Memória da aba, notebook ≤ 600 MB | 453 a 570 MB; uma série com 637 MB |
| Dados antes da interação, notebook / celular ≤ 1,5 / ≤ 1 MB | **Falhou**: 4,2 / 2,6 MB (`pmtiles://`); 2,5 / 1,6 MB (`z/x/y`) |

O plano B não corrige nenhuma das falhas do celular, que já roda "só MapLibre com `fill-extrusion`"; a imersão lenta é carga de dados e geometria, não sincronização. As causas e saídas estão em [Achados](#achados).

## O que foi montado

Código de prova (não é produção) em [`packages/map/prova/`](../../packages/map/prova/):

- MapLibre GL JS 6.20.0, PMTiles 4.5.0, three.js 0.187.0; build de produção (Vite) servido com brotli.
- Dados do E04-00 no R2 local pelo Worker de tiles: base, prédios (`fill-extrusion`) e relevo `raster-dem` Terrarium, exagero 1,4 (1,2 no celular). Estilo mínimo, rótulos com fonte local.
- `CustomLayerInterface` (`renderingMode: '3d'`) no mesmo contexto WebGL: cubo de 20 × 20 × 30 m ancorado no relevo, luz direcional com sombra 2048 sobre uma malha de 240 × 240 m que copia o relevo.
- Botão de foco: voo até z17 e prédios do raio de 500 m extrudados em three.js (756 prédios, ~35 mil triângulos), no thread principal.
- Perfil "leve" (ponteiro grosso, sem user-agent): sem three.js, `maxPitch` 60°, `pixelRatio` ≤ 2, prédios a partir de z15.
- Os tiles do m0 não têm feição por prédio (104 feições agrupadas por altura na vista): a amostra com id sai do recorte OSM do cache (`amostra.py`, 4.175 vias em ~2,2 km).

### Como a camada se ancora

1. Vértices em metros numa cena local com origem no foco; a matriz da câmera é `mainMatrix × translação(origem) × escala`, multiplicada em float64.
2. O Mercator tem y para o sul: o espelho (`escala y negativa`) vai **na matriz da câmera**. Num grupo da cena o three.js inverte a face da frente e desenha o avesso (erro que a própria prova cometeu e corrigiu; há verificação de faces em `medir-tremor.mjs`).
3. A altura do metro em Mercator usa a latitude do **centro da vista**, como o MapLibre.
4. `queryTerrainElevation` a cada quadro (na 6.20 devolve a superfície desenhada, já com o exagero).
5. `renderer.resetState()` e `setViewport` com o tamanho do buffer a cada quadro.

## Como foi medido

- Máquina do [laboratório](../revisoes/laboratorio/README.md): i7-13620H, 16 GB, Intel UHD Graphics (Direct3D 11, GPU confirmada), Windows 11, Chrome for Testing 159 (Playwright 1.65.1). Página e tiles locais (`wrangler dev`, porta 8788).
- `tests/lab/medir.mjs`: 3 execuções por perfil, 60 s de gestos e 20 s no foco; tempo = p75, fps = mediana. Perfis `notebook` (1536 × 864, DPR 1,25) e `android` (412 × 823, DPR 2,625, CPU 4×, 4G 9 Mbps/170 ms).
- `__mapReady` = primeiro `idle` do mapa (todos os tiles da vista desenhados, inclusive relevo): mais exigente que o `load` ou o primeiro gesto aceito.
- **Carga:** outros agentes rodavam na máquina o tempo todo; não houve janela ociosa. A CPU foi amostrada a cada 5 s (o navegador medido entra na conta); a coluna "carga" traz a mediana da série, sempre acima dos 20% que o laboratório pede. Todas as séries estão abaixo e na [planilha](../revisoes/laboratorio/resultados.csv); nenhuma foi descartada.

## Resultados do laboratório

`pmtiles://` é o caminho previsto no E05-02. `z/x/y` é a mesma base entregue pelo Worker como TileJSON (`?fonte=xyz`). Interativo e imersão são p75; fps e dados, mediana; memória, máximo.

### Notebook

| Série | Tiles | Carga | Interativo | fps navegando (p5) | fps no foco | Imersão | Dados / sessão | Memória |
|---|---|---|---|---|---|---|---|---|
| A | `pmtiles://` | 64% | 1,9 s | 58,6 (59,5) | — | — | 4,2 / 36 MB | 511 MB |
| B | `z/x/y` | 52% | 1,5 s | 59,6 (59,5) | — | — | 2,5 / 8 MB | 491 MB |
| C | `pmtiles://` | 55% | 1,7 s | 59,0 (59,5) | — | — | 4,7 / 36 MB | 453 MB |
| D | `z/x/y` | 66% | 1,7 s | 59,4 (59,5) | — | — | 2,5 / 6 MB | 485 MB |
| E | `pmtiles://` | 82%, 0,1 GB livre | 2,8 s | 53,9 (29,9) | 50,0 | 3,3 s | 4,2 / 44 MB | 570 MB |
| F | `z/x/y` | 65%, 0,5 GB livre | 7,0 s | 57,6 (59,2) | 56,1 | 2,1 s | 2,5 / 5 MB | 637 MB |

Em A–D o foco e a imersão não valem (célula "—"): o botão disparava o voo com um gesto ainda em curso, que o cancelava; corrigido (`map.stop()` antes do `flyTo`) antes de E e F. A e B ainda desenhavam o cubo pelo avesso (corrigido antes de C). Nenhum dos dois erros muda o que a navegação mede de forma relevante, e E e F, já corrigidas, passam sozinhas no fps. O celular não carrega a camada three.js.

### Celular (emulação)

| Série | Variante | Carga | Interativo | fps navegando (p5) | Dados / sessão | Heap JS | Memória |
|---|---|---|---|---|---|---|---|
| A | `pmtiles://` | 64% | **5,0 s** | 49,6 (29,9) | 2,6 / 8 MB | 39 MB | 315 MB |
| A2 | `pmtiles://` | 64% | **5,1 s** | 49,5 (29,9) | 2,7 / 7 MB | 44 MB | 343 MB |
| B | `z/x/y` | 52% | 3,8 s | 55,3 (30,0) | 1,6 / 2 MB | 47 MB | 314 MB |
| — | `pmtiles://`, sem relevo | 85% | 4,2 s | 58,5 (59,5) | 1,9 / 6 MB | 36 MB | 321 MB |

- fps tem teto de 60: no notebook, A–D mostram p5 de 59,5 (95% dos quadros no vsync). Só a série E, sem memória livre, caiu (um quadro de 1,3 s).
- No celular houve tarefas longas com CPU 4× (3 a 25 por minuto, até 150 ms), acima da regra 1 da §9.9.
- Pacotes (gzip): MapLibre 303 KB + worker 160 KB; camada three.js 135 KB (orçamento 180 KB), baixada só no desktop depois do mapa.

### De onde vem o tempo no celular

`medir-carga.mjs`, variantes intercaladas, 3 execuções, mediana, mesma emulação:

| Variante | Interativo | Código | Base | Relevo | Prédios |
|---|---|---|---|---|---|
| `pmtiles://` | 4,9 s | 268 KB | 1.022 KB | 832 KB | 391 KB |
| `z/x/y` | 3,4 s | 268 KB | 299 KB | 912 KB | 77 KB |
| `pmtiles://` sem relevo | 3,6 s | 268 KB | 1.153 KB | 17 KB | 465 KB |
| `pmtiles://` sem prédios | 4,3 s | 268 KB | 857 KB | 930 KB | 17 KB |

## Ancoragem e tremor

`medir-tremor.mjs`: 9 âncoras no foco (desnível 8,5 m) e 9 na encosta mais íngreme a ~1 km (38,9 m). Cada vista é capturada duas vezes, uma com a camada `circle` do MapLibre (elevada pela GPU sobre o relevo) e outra com pontos do three.js nas mesmas coordenadas; o erro é a distância entre os centros das manchas, em pixels do aparelho. 72 vistas por local (zoom 14–19 × inclinação 0/45/60/70° × 3 rumos).

| Zoom | Foco: mediana / p95 / máx. (px) | Encosta: mediana / p95 / máx. (px) | Vértices em Mercator absoluto: máx. (px) |
|---|---|---|---|
| 15 | 0,09 / 0,17 / 0,19 | 0,07 / 0,16 / 0,17 | 1,5 |
| 16 | 0,10 / 0,17 / 0,18 | 0,09 / 0,19 / 0,21 | 3,1 |
| 17 | 0,09 / 0,16 / 0,21 | 0,08 / 0,15 / 0,21 | 6,1 |
| 18 | 0,09 / 0,18 / 0,21 | 0,09 / 0,18 / 0,23 | 12,5 |
| 19 | 0,10 / 0,20 / 0,24 | 0,10 / 0,19 / 0,26 | 28,5 |

931 pares medidos. A última coluna é a conta em float32 sem a origem local.

- **Entre quadros:** em 40 passos mínimos de câmera, o deslocamento entre as duas marcas variou 0,23 px no p95 (máximo 0,30), o ruído de achar o centro da mancha.
- **Animação contínua** (6 s, ~395 quadros, zoom 16→18,5, giro 170°, inclinação 40→70°), com a conta refeita em float32 como na GPU: erro máximo 0,001 px com origem local; **14 px** com vértices em Mercator absoluto (o jeito ingênuo treme).
- A altura com a latitude da origem, em vez da do centro, erra só 0,05 px a 3 km (z14,5); usar a do centro zera.
- **Zoom 14:** as marcas se encostam e não dá para separar; está abaixo da ativação da imersão (z15).
- **Altitude do mesmo ponto por zoom:** 1080,1 m (z12), 1082,7 (z13), 1083,4 (z14), 1083,6 (z15–19). Estável onde a imersão liga; abaixo disso a malha precisa ser reancorada.
- **Oclusão:** o cubo enterrado 60 m some atrás do relevo (3.801 → 0 pixels): a camada divide a profundidade com o mapa.
- **Sombra:** não cai nas camadas do MapLibre. Precisa do receptor próprio (3.721 amostras, 3 a 10 ms quando o relevo muda, 19 vezes em toda a bateria) e, sobre prédios, de prédios desenhados pelo three.js.

Capturas (marcas das duas camadas sobrepostas e o cubo): [z15](../revisoes/capturas/E05-01/ancoras-z15-p60.jpg), [z17](../revisoes/capturas/E05-01/ancoras-z17-p70.jpg), [z19](../revisoes/capturas/E05-01/ancoras-z19-p60.jpg). Foco com sombra: [`opacity` 0](../revisoes/capturas/E05-01/foco-estado-opacidade.jpg). Sobra com [altura 0](../revisoes/capturas/E05-01/foco-altura-zero-sobra.jpg).

## §9.4: esconder a extrusão no foco

`medir-predios.mjs`, extrusão pintada de vermelho, z17,8; "sobra" = pixels vermelhos sem a malha three.js por cima.

| Método | Sobra | Custo | Observação |
|---|---|---|---|
| `feature-state` → **altura 0** (texto da §9.4) | **35,8%** | `setFeatureState` 1–3 ms (756 prédios) | Não esconde: sobra uma placa plana na altura do relevo do centroide, que corta ou flutua na encosta |
| `feature-state` → **`fill-extrusion-opacity` 0** | **0%** | idem | A GPU descarta o prédio inteiro. **Adotar** |
| Alternativo: extrusão desligada em z ≥ 16 | 0% | sem id | Funciona, mas troca tudo de uma vez em z16, exige o three.js só a partir de z16 (abaixo há duplicata) e cobrir **todos** os prédios visíveis, não só o raio |

No alternativo, desligar a única camada da fonte faz o MapLibre descartar os tiles e `querySourceFeatures` voltar vazio; é preciso manter uma camada transparente na fonte. O thread principal levou 17–33 ms para extrudar ~770 polígonos (a regra de 8 ms da §9.9 exige o worker do E06-02); a ativação teve tarefa longa de até 73 ms.

## Achados

**E05 (motor do mapa)**
1. **Tiles por `z/x/y` em vez de `pmtiles://`.** O MapLibre pede o mesmo tile z14 várias vezes (zoom sobreposto) e o Chrome não reaproveita respostas 206: na carga do celular, a mesma faixa de 136 KB da base desceu 5 vezes. Por URL de tile o cache do navegador resolve: dados até interativo 2,6 → 1,6 MB, sessão do notebook 36 → 5–8 MB, interativo no celular 5,0 → 3,8 s. O Worker do E01-05 já entrega essa rota. **Decisão pendente do orquestrador:** o E05-02 pede o "protocolo `pmtiles://`"; recomendo a rota TileJSON (ou deduplicar os pedidos dentro do protocolo). Esta prova não muda o escopo.
2. `setFocusBuildings(ids, oculto)` deve usar `fill-extrusion-opacity` por `feature-state` (a §9.4 fala em altura). Conferido na 6.20.0.
3. Memória no celular fica acima de 300 MB com `z/x/y` (314) e sem relevo (321): o E05-08 precisa atacá-la por outro lado (cache de tiles, `pixelRatio`, antisserrilhado, 2D automático).

**E04 (pipeline)**
4. O relevo é o maior peso: ~830–910 KB dos 1,56 MB no celular (PNG de ~100 KB por tile z14; orçamento 60 KB). WebP no E04-03 é condição para chegar perto de 1 MB; o código do mapa soma 268 KB comprimidos.
5. `{ibge}-predios` precisa de **id numérico por prédio** (E04-04), sem agrupar por altura.

**E06 (imersão)**
6. Reaproveitar a ancoragem acima; incluir a verificação de faces.
7. `MeshLambertMaterial` basta aqui; material com brilho precisa separar vista e projeção.
8. Sombra: receptor sobre o relevo e prédios próprios; `shadowMap.autoUpdate = false` com sol parado (não usado na prova).
9. **Imersão é o ponto mais apertado.** Do toque ao pronto (voo de 800 ms + dados + malha): 3,3 e 2,1 s no laboratório carregado; 1,4 a 2,1 s numa conferência avulsa, fora do laboratório. A meta de 1,5 s precisa ser provada no E06-02: preparar a geometria durante o voo, no worker, sem fonte GeoJSON nova na hora do foco. A prova ainda não tem oclusão, fachadas nem árvores.
10. O fps no foco ficou em 50,0 na série pior (p5 29,9), com 35 mil triângulos: a folga para a imersão completa é desconhecida; o E06-08 (degradação) é obrigatório.

## Limitações

- **Sem aparelho físico.** O perfil `android` não reduz GPU nem Web Workers: o fps do celular só reprovaria, nunca aprova; tempo e memória reais podem ser piores. O RNF-52 segue pendente (A1, A2, A3).
- O "notebook" tem CPU mais forte que o A1 e UHD Graphics, não Iris Xe. Sem iPhone nem Safari.
- Máquina carregada por outros processos.
- Tiles locais, sem CDN, TLS ou distância; rótulos com fonte local (glifos remotos somariam bytes). Prédios só do OSM (menos densos que o Overture do produto).
- A cena three.js é pequena (um cubo na navegação; ~35 mil triângulos no foco, contra o teto de 1,5 milhão). Não há N8AO, árvores nem marcos: a prova mostra que a integração funciona, não que a imersão completa cabe em 50 fps.
- A "memória da aba" do laboratório não inclui o processo de GPU, que no gráfico integrado usa a mesma RAM.

## Como reproduzir

```sh
node pipeline/python.mjs -m m0.build            # se faltar no cache; publicar com r2:put
node pipeline/python.mjs packages/map/prova/amostra.py
pnpm --filter @imobiliary/tiles dev             # porta 8788
node packages/map/prova/servir.mjs              # porta 8796
node tests/lab/medir.mjs http://127.0.0.1:8796/ --marco M0        # e "…/?fonte=xyz"
node packages/map/prova/medir-tremor.mjs
node packages/map/prova/medir-predios.mjs
node packages/map/prova/medir-carga.mjs
```

Saídas em `packages/map/prova/test-results/` (fora do git). A pasta da prova sai quando o E05-02 e o E06-01 a substituírem.

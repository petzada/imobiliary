# E05 — Motor do mapa (MapLibre)

Milestone: **M0** (prova técnica) e **M1** · Trilha: **A (Mapa)** · Área de código: `packages/map` (exceto `src/immersion`, que é do E06)
Referências no PRD: §9.3, §9.5, §9.6, §9.7, §9.8, §9.9, D1, D8, RF-07, RF-20 a RF-26, RF-35

**Objetivo:** um componente de mapa reutilizável (vitrine, painel, admin) que carrega o ABC em segundos, navega a 60 fps no desktop e 30 fps no celular, e expõe uma API simples para as telas.
**Escopo:** prova técnica de risco, componente `<MapView>`, estilo "maquete", camada de imóveis com agrupamento, câmera, destaque do prédio, controles/HUD, perfis de qualidade, sol, mapa 2D fora da cobertura.
**Entrega esperada:** `@imobiliary/map` com API documentada (§10.5.4) usada pela vitrine e pelo seletor de local do painel; metas da §9.7 atendidas no laboratório de aparelhos.
**Não fazer:** sombras, oclusão, árvores e marcos (E06); regras de negócio (filtros, leads) — o mapa recebe dados prontos; curvas de nível (fora do MVP).

---

### E05-01 Prova técnica (gate do M0)
- **Objetivo:** eliminar o maior risco técnico antes de investir nas telas.
- **Escopo:** MapLibre v6 + PMTiles do ABC v0 + relevo + `fill-extrusion` + uma `CustomLayerInterface` three.js desenhando um cubo com sombra direcional ancorado no relevo; medir fps e tempo até interativo num notebook com gráfico integrado e num Android intermediário.
- **Entrega esperada:** relatório em `docs/adr/0001-prova-mapa.md` com números; decisão registrada: seguir com o híbrido ou acionar o plano B (§18).
- **Não fazer:** código de produção; estilo final.
- **Depende de:** E04-00 · **RF/RNF:** D1, §9.7 · **Tamanho:** M

### E05-02 Componente `<MapView>`
- **Objetivo:** ciclo de vida do mapa encapsulado.
- **Escopo:** carga tardia do MapLibre (após o HTML), protocolo `pmtiles://`, leitura do `coverage.json` e montagem das fontes por município + base Brasil (se a base Brasil ainda não existir, municípios sem cobertura mostram só a lista e o aviso), detecção de WebGL 2 (sem ele, emite `unsupported` para a tela aplicar o RF-07), destruição sem vazamento, eventos tipados (`ready`, `select`, `hover`, `camera`).
- **Entrega esperada:** montar/desmontar 20× sem crescer memória; mapa interativo ≤ 3 s (p75) no desktop de referência.
- **Não fazer:** UI ao redor do mapa.
- **Depende de:** E05-01, E02-06 · **RF/RNF:** RF-02, RF-07 · **Tamanho:** M

### E05-03 Estilo "maquete ao sol"
- **Objetivo:** o visual aprovado no protótipo, agora em escala.
- **Escopo:** estilo MapLibre: chão quente claro, ruas brancas com contorno, água azul clara, verde Evergreen claro, prédios quase brancos com `fill-extrusion-vertical-gradient` e cantos arredondados, cor por classe (casa com tom cerâmico suave), céu/névoa com `sky`, luz com posição do sol (E05-09), rótulos de rua acompanhando a via, POIs principais; exagero de relevo 1,4 (desktop) e 1,2 (celular).
- **Entrega esperada:** capturas de referência aprovadas na revisão de realismo (E20-06); contraste de rótulos ≥ 4,5:1.
- **Não fazer:** cores fora dos tokens; texturas fotográficas.
- **Depende de:** E05-02, E03-01 · **RF/RNF:** §9.8 · **Tamanho:** M

### E05-04 Camada de imóveis e agrupamento
- **Objetivo:** milhares de pins sem custo de DOM.
- **Escopo:** fonte GeoJSON com `cluster: true` (raio 50 px, até z16) a partir de `ListingPublic`; camada `symbol` com sprite (E03-05) e preço curto; estados por `feature-state` (hover, selecionado, esmaecido por filtro); grupo mostra contagem e aproxima ao clicar; um único marcador HTML para o imóvel selecionado; círculo de 400 m para nível aproximado.
- **Entrega esperada:** 2.000 imóveis de fixture navegando a 60 fps no desktop; hover lista↔pin em < 50 ms.
- **Não fazer:** HTML por pin (causa do problema no protótipo).
- **Depende de:** E05-02, E02-03, E03-05 · **RF/RNF:** RF-21, RF-22, RF-24 · **Tamanho:** M

### E05-05 Câmera
- **Objetivo:** movimentos que dão sensação de lugar real.
- **Escopo:** `flyTo` com curva suave e duração proporcional à distância; enquadrar carteira (bounds com margem dos painéis); voo até imóvel com inclinação 55–60° e distância por tipo (casa 320 m, apartamento 400 m) deslocando o alvo para não ficar sob a ficha; "girar em volta"; câmera nunca atravessa o relevo; limites de navegação na cobertura + margem; `prefers-reduced-motion` troca voo por corte.
- **Entrega esperada:** deep link abre a câmera no imóvel sem animação de entrada desnecessária; testes de limites.
- **Não fazer:** câmera em primeira pessoa.
- **Depende de:** E05-02 · **RF/RNF:** RF-14, RF-22, RF-34, RNF-41 · **Tamanho:** S

### E05-06 Destaque do prédio do imóvel
- **Objetivo:** o imóvel exato salta aos olhos.
- **Escopo:** para nível exato com `building_ref`: `feature-state` no prédio (cor azul clara, contorno azul) e altura = pavimentos × 3,1 m informados pelo corretor; sem prédio associado: marcador de lote; nível rua/aproximado: nunca destacar prédio. Também implementa a extensão para a imersão (§10.5.4): `registerImmersion`, `setFocusBuildings` (mesmo mecanismo de `feature-state`), `getSunDirection`, `onQualityChange` — o E06 nunca edita o estilo.
- **Entrega esperada:** destaque correto nos 8 imóveis do seed; nenhum destaque em imóveis não exatos (teste).
- **Não fazer:** mostrar o prédio exato no nível aproximado.
- **Depende de:** E05-04 · **RF/RNF:** RF-24, RNF-20 · **Tamanho:** S

### E05-07 Controles e HUD
- **Objetivo:** controles mínimos e precisos.
- **Escopo:** bússola (volta ao norte), zoom, alternar 2D/3D, enquadrar carteira, liga/desliga rótulos; escala gráfica; leitura de coordenada sob o cursor no desktop (WGS84 + UTM 23S + altitude ≈ com fonte); atribuições de dados.
- **Entrega esperada:** todos os controles por teclado; HUD oculto no celular.
- **Não fazer:** ferramentas de medição.
- **Depende de:** E05-02 · **RF/RNF:** RF-23, RF-26 · **Tamanho:** S

### E05-08 Perfis de qualidade e modo celular
- **Objetivo:** mesma base, custo adaptado ao aparelho (D8).
- **Escopo:** perfis `alto` (imersão completa), `medio` (imersão reduzida: sombra 1024, sem oclusão, sem fachadas, árvores sem sombra), `leve` (sem imersão — celular e desktops fracos; no celular `maxPitch` 60°, prédios a partir de z15, `pixelRatio` ≤ 2, menos rótulos), `2d` (sem relevo); escolha automática por `deviceMemory`, tela e tempo do primeiro quadro; troca manual pelo usuário.
- **Entrega esperada:** ≥ 30 fps no Android de referência no perfil leve; abertura automática em 2D quando primeiro quadro > 1,5 s.
- **Não fazer:** detecção por user-agent.
- **Depende de:** E05-02 · **RF/RNF:** D8, §9.6 · **Tamanho:** S

### E05-09 Sol
- **Objetivo:** luz coerente com data e hora reais.
- **Escopo:** `suncalc` para a coordenada do centro da vista e data/hora (padrão: agora, fuso de São Paulo); atualiza a luz do estilo MapLibre e publica a direção do sol para o E06; transição suave ao mudar a hora; animação "dia inteiro".
- **Entrega esperada:** direção do sol confere com tabela de referência (azimute/elevação) em 3 datas.
- **Não fazer:** previsão do tempo ou nuvens.
- **Depende de:** E05-02 · **RF/RNF:** RF-35 · **Tamanho:** S

### E05-10 Seletor de local para o painel
- **Objetivo:** reaproveitar o mapa no cadastro de imóvel (RF-41).
- **Escopo:** modo `picker`: clique no mapa devolve coordenada, prédio Overture sob o ponto (id, centroide, classe, consultado nos tiles) e rua mais próxima via `geo.nearestStreet` (`street_segment`); arrastar o pin para ajustar.
- **Entrega esperada:** precisão de encaixe no prédio em 20 cliques de teste.
- **Não fazer:** formulário do cadastro (E10-02).
- **Depende de:** E05-04 · **RF/RNF:** RF-41 · **Tamanho:** S

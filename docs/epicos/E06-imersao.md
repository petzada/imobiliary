# E06 — Camada de imersão (three.js) e marcos 3D

Milestone: **M5** (E06-06/07 começam na S2–S3; o restante na S5, após o M1) · Trilha: **A (Mapa)** · Área de código: `packages/map/src/immersion`, `assets/3d`
Referências no PRD: §9.4, §9.8, §9.9, D1, D30, RF-25

**Objetivo:** a "beleza única" do produto: perto do imóvel em foco, o mapa vira maquete iluminada pelo sol real, com sombras, oclusão, fachadas, árvores e marcos reconhecíveis, sem sacrificar a fluidez.
**Escopo:** camada customizada three.js sincronizada com o MapLibre, malhas de prédios no foco geradas em worker, iluminação e sombras, fachadas procedurais, árvores instanciadas, marcos GLB, qualidade adaptativa e transições.
**Entrega esperada:** no perfil `alto`, foco com sombras e oclusão a ≥ 50 fps no notebook de referência; revisão de realismo (E20-06) aprovada; desativa sozinha quando o aparelho não aguenta.
**Não fazer:** imersão no celular (D8); texturas fotográficas de fachada; reflexos dinâmicos de água; pessoas e carros animados; modelagem da cidade inteira no Blender.

---

### E06-01 Camada customizada e sincronização
- **Objetivo:** three.js desenhando no mesmo contexto WebGL do MapLibre, ancorado no relevo.
- **Escopo:** `CustomLayerInterface` com renderer compartilhado; conversão de coordenadas (Mercator → cena local com origem no foco para evitar perda de precisão); altura do relevo amostrada via `queryTerrainElevation`; ativa com zoom ≥ 15 e câmera lenta; desativa ao afastar.
- **Entrega esperada:** cubo de teste parado no lugar certo ao girar/inclinar/aproximar, sem tremer (critério da prova E05-01 mantido).
- **Não fazer:** renderer separado com canvas sobreposto.
- **Depende de:** E05-01 (gate), E05-02 · **RF/RNF:** D1 · **Tamanho:** M

### E06-02 Prédios do foco em worker
- **Objetivo:** geometria rica só onde importa, sem travar a interface.
- **Escopo:** `querySourceFeatures` no raio ~500 m → Web Worker gera malhas com telhados por classe (casa: duas águas procedural; prédio: laje com platibanda; comercial: laje), base no relevo; oculta a `fill-extrusion` desses prédios chamando `setFocusBuildings(ids, true)` do E05 (plano B, também via API do E05: desligar a extrusão em z ≥ 16); descarte de geometrias ao sair do foco.
- **Entrega esperada:** geração de 3.000 prédios em < 300 ms no worker; nenhuma tarefa > 8 ms no main thread; sem prédio duplicado visível.
- **Não fazer:** gerar geometria no main thread.
- **Depende de:** E06-01, E04-04 · **RF/RNF:** §9.9 · **Tamanho:** L

### E06-03 Luz, sombra e oclusão
- **Objetivo:** a sensação de maquete ao sol.
- **Escopo:** luz direcional do E05-09 com sombras (mapa 2048 no perfil alto, 1024 no médio, frustum ajustado ao foco), hemisférica suave, oclusão de ambiente em tela (N8AO ou equivalente) desligável, tone mapping coerente com o estilo, névoa igual à do MapLibre.
- **Entrega esperada:** sombras sem serrilhado visível a 300 m; troca de hora sem saltos; custo medido por efeito no relatório de performance.
- **Não fazer:** iluminação global em tempo real.
- **Depende de:** E06-02, E05-09 · **RF/RNF:** RF-25, RF-35 · **Tamanho:** M

### E06-04 Fachadas procedurais
- **Objetivo:** prédios que parecem prédios, sem texturas pesadas.
- **Escopo:** shader de janelas por pavimento (3,1 m) com espaçamento por classe, leve variação de tom por prédio (semente pelo id), térreo diferenciado em comerciais; desligado no perfil médio.
- **Entrega esperada:** custo do shader ≤ 1 ms por quadro no notebook de referência.
- **Não fazer:** fotos de fachada; janelas iluminadas à noite.
- **Depende de:** E06-02 · **RF/RNF:** §9.8 · **Tamanho:** S

### E06-05 Árvores
- **Objetivo:** vegetação crível e leve.
- **Escopo:** `InstancedMesh` a partir de `{ibge}-arvores`; 3 espécies/portes com variação de cor Evergreen; LOD (copa detalhada perto, impostor simples longe); sombra projetada só no perfil alto.
- **Entrega esperada:** 10.000 árvores no foco em ≤ 3 draw calls.
- **Não fazer:** árvores fora do foco.
- **Depende de:** E06-01, E04-05 · **Tamanho:** S

### E06-06 Pipeline de marcos (Blender → GLB)
- **Objetivo:** padronizar a entrada de modelos para a modelagem começar cedo.
- **Escopo:** convenções em `assets/3d/README.md` (escala em metros, origem no centro da base, norte = −Z, georreferência em `{marco}.json`); exportação glTF → `gltfpack` (Meshopt) + texturas KTX2; script de validação do orçamento (≤ 30 mil triângulos, ≤ 1 MB) rodando no CI.
- **Entrega esperada:** um marco de teste passa na validação; visualização simples num `three.js` isolado.
- **Não fazer:** carregar marcos no mapa (é do E06-10); modelos sem fonte (.blend) versionada.
- **Depende de:** E01-01 · **RF/RNF:** D30 · **Tamanho:** S

### E06-07 Modelagem dos 14 marcos
- **Objetivo:** reconhecimento local imediato (lista na §9.4).
- **Escopo:** 2 marcos por cidade do ABC, modelados no Blender (MCP permitido), estilo maquete (materiais claros, sem fotorrealismo de textura), conferidos com fotos de referência; substituição livre se faltar referência, mantendo 14.
- **Entrega esperada:** 14 GLBs no orçamento; revisão de realismo aprovada (reconhecíveis por moradores).
- **Não fazer:** marcos fora do ABC no MVP.
- **Depende de:** E06-06 · **RF/RNF:** D30 · **Tamanho:** L (paralelizável por cidade)

### E06-10 Carregador de marcos no mapa
- **Objetivo:** marcos aparecem no lugar certo, só quando perto.
- **Escopo:** leitura dos `{marco}.json`; carregamento por proximidade no foco; ancoragem no relevo; descarte ao sair; esconder o prédio Overture correspondente via `setFocusBuildings`.
- **Entrega esperada:** 14 marcos posicionados com erro < 2 m; troca sem "pipoco" (E06-09).
- **Não fazer:** carregar todos os marcos na abertura.
- **Depende de:** E06-01, E06-06 · **RF/RNF:** D30, RF-25 · **Tamanho:** S

### E06-08 Qualidade adaptativa e renderização sob demanda
- **Objetivo:** fluidez e bateria.
- **Escopo:** medir tempo de quadro; se média > 22 ms por 2 s, reduzir em ordem: oclusão → resolução de sombra → fachadas → sombra das árvores → árvores → desligar camada (perfil `leve`), avisando via `onQualityChange`; restaurar quando sobrar folga; `triggerRepaint` só quando há animação; pausar em aba oculta.
- **Entrega esperada:** com a câmera parada, GPU ociosa (sem quadros contínuos); degradação observável e reversível.
- **Não fazer:** laço de renderização contínuo.
- **Depende de:** E06-03 · **RF/RNF:** §9.9 · **Tamanho:** S

### E06-09 Transições
- **Objetivo:** nada "pisca" ou "salta".
- **Escopo:** fade-in de prédios e árvores do foco, transição entre extrusão do MapLibre e malha three.js sem descontinuidade, pulso suave no imóvel selecionado (desligado com `prefers-reduced-motion`).
- **Entrega esperada:** gravação de tela aprovada na revisão de realismo.
- **Não fazer:** animações decorativas sem função.
- **Depende de:** E06-02 · **RF/RNF:** RNF-41 · **Tamanho:** S

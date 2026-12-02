# E04 — Pipeline de dados do mapa

Milestone: **M0** (Santo André manual e recortes), **M1** (ABC final e base Brasil) e **M4** (expansão por município) · Trilha: **A (Mapa)** · Área de código: `pipeline/`, `.github/workflows/map-*.yml`, `apps/jobs/src/coverage`
Referências no PRD: §9.1, §9.2, D2, D19, D26, RF-93, RF-94, RNF-02

**Objetivo:** produzir, publicar e atualizar os arquivos do mapa (base, prédios, relevo, pontos de interesse, árvores) para o ABC e para qualquer município que receba um imóvel, sem tocar no app.
**Escopo:** recorte OSM, prédios Overture com altura, relevo ANADEM, perfil Planetiler, POIs no Postgres, árvores, base 2D do Brasil, publicação versionada, workflow de expansão.
**Entrega esperada:** os 7 municípios do ABC publicados no R2 com manifesto `coverage.json`; um município novo é gerado e publicado em < 24 h a partir de um evento de fila; base 2D do Brasil disponível para cidades ainda sem 3D.
**Não fazer:** Open Buildings (altura por satélite) — fora de escopo pela D2; tiles dinâmicos de imóveis (portal V2); edição manual de prédios.

---

### E04-00 Build manual de Santo André (para a prova técnica)
- **Objetivo:** dar ao E05-01 dados reais na S1 sem esperar o pipeline completo.
- **Escopo:** Planetiler com perfil padrão (OpenMapTiles) recortado para Santo André + relevo Terrarium da AWS (como no protótipo) empacotados em PMTiles e enviados ao R2 de dev.
- **Entrega esperada:** arquivos disponíveis até o 2º dia útil da S1; descartados quando o E04-07 publicar o ABC.
- **Não fazer:** reaproveitar este build em produção.
- **Depende de:** E01-05 · **RF/RNF:** D1 · **Tamanho:** S

### E04-01 Recorte OSM por município
- **Objetivo:** extrato OSM de cada município com margem.
- **Escopo:** baixar o extrato Brasil da Geofabrik (cache mensal no runner); polígonos IBGE dos municípios (malha municipal oficial); `osmium extract` com buffer de 2 km; saída `.osm.pbf` por código IBGE.
- **Entrega esperada:** script `pipeline/osm/extract.sh {ibge}` idempotente; os 7 do ABC gerados.
- **Não fazer:** baixar o planeta.
- **Depende de:** E01-01 · **Tamanho:** S

### E04-02 Prédios Overture com altura
- **Objetivo:** contornos completos com altura plausível.
- **Escopo:** DuckDB lendo Overture Buildings (Parquet público) pelo bbox e recortando pelo polígono; altura = `height` (Overture/OSM) → `num_floors`/`building:levels` × 3,1 m → padrão por classe (casa 6 m; residencial 18 m; comercial 8 m; industrial 10 m; garagem 3 m); classe normalizada (`casa`, `predio`, `comercial`, `industrial`, `outro`) para o estilo e os telhados; id estável.
- **Entrega esperada:** GeoParquet por município + relatório de cobertura (prédios, % com altura real).
- **Não fazer:** altura por raster de satélite.
- **Depende de:** E04-01 · **RF/RNF:** D2 · **Tamanho:** M

### E04-03 Relevo
- **Objetivo:** relevo contínuo e leve.
- **Escopo:** confirmar licença do ANADEM (tarefa P7); recorte do ANADEM v1 (ou Copernicus GLO-30 se P7 falhar); `gdalwarp` para EPSG:3857; codificação Terrarium em WebP, z8–z14; empacotar em PMTiles; atribuição registrada no manifesto.
- **Entrega esperada:** `{ibge}-dem.pmtiles` com relevo sem degraus visíveis em z14 e tamanho medido.
- **Não fazer:** curvas de nível pré-renderizadas (fora do MVP).
- **Depende de:** E04-01 (polígonos) · **RF/RNF:** D26 · **Tamanho:** M

### E04-04 Perfil Planetiler (base e prédios)
- **Objetivo:** tiles vetoriais enxutos com o que o estilo precisa.
- **Escopo:** perfil próprio: camadas `roads` (classe, nome, ponte/túnel), `water`, `green`, `rail`, `landuse` simplificado, `place_labels`, `buildings` (`render_height`, `class`, `id`) a partir de z14; simplificação por zoom; orçamento: tile médio ≤ 150 KB e máximo ≤ 500 KB.
- **Entrega esperada:** `{ibge}-base.pmtiles` e `{ibge}-predios.pmtiles`; relatório de tamanho por zoom anexado ao PR.
- **Não fazer:** camadas não usadas pelo estilo (POIs comerciais detalhados, limites administrativos finos).
- **Depende de:** E04-01, E04-02 · **RF/RNF:** RNF §9.7 · **Tamanho:** L

### E04-05 Pontos de interesse, ruas, bairros e árvores
- **Objetivo:** dados para o entorno (RF-31), para o nível "rua" e a rua mais próxima (E02-04, E05-10) e para a vegetação da camada de imersão.
- **Escopo:** extrair do OSM estações, escolas, saúde, mercados, parques, shoppings → tabela `poi` (com `versao`) e camada de rótulos; ruas nomeadas → `street_segment`; bairros (`place=suburb|neighbourhood|quarter`) → `neighborhood`; árvores: `natural=tree` + amostragem em áreas verdes e ao longo de ruas residenciais/terciárias (calçadas) → `{ibge}-arvores.pmtiles` (pontos com espécie/porte aleatórios estáveis).
- **Entrega esperada:** `poi`, `street_segment` e `neighborhood` carregadas para o ABC; evento `poi.updated` emitido ao mudar a versão.
- **Não fazer:** POIs de fontes pagas.
- **Depende de:** E04-01, E02-01 · **RF/RNF:** RF-31 · **Tamanho:** M

### E04-06 Publicação versionada e cobertura
- **Objetivo:** publicar sem quebrar quem está navegando.
- **Escopo:** upload para R2 com versão no nome; manifesto `coverage.json` (municípios, bbox, versões, atribuições); troca atômica do manifesto; versões anteriores mantidas 30 dias; atualização de `municipality_coverage`; rollback por comando.
- **Entrega esperada:** publicar duas versões seguidas sem erro no cliente; rollback testado.
- **Não fazer:** purge de cache de arquivos versionados (não é necessário).
- **Depende de:** E04-04, E01-05 · **RF/RNF:** RF-93 · **Tamanho:** S

### E04-07 Primeiro build do ABC
- **Objetivo:** mapa real do lançamento disponível cedo para as outras trilhas.
- **Escopo:** rodar E04-01 a E04-06 para os 7 municípios; medir tempo e tamanhos.
- **Entrega esperada:** ABC publicado até o fim do M0 (versão "v0", aceita qualidade provisória) e versão final até o fim do M1.
- **Não fazer:** otimizar estilo (E05-03).
- **Depende de:** E04-06 · **Tamanho:** S

### E04-08 Base 2D do Brasil
- **Objetivo:** mapa para imóveis em cidades ainda sem 3D (RF-42, RF-94) sem depender de tiles de terceiros.
- **Escopo:** build Planetiler do extrato Brasil, só base (ruas, água, verde, rótulos), z0–z14, sem prédios e sem relevo; `brasil-base.pmtiles` atualizado mensalmente.
- **Entrega esperada:** arquivo publicado e usado pelo estilo fora da cobertura 3D.
- **Não fazer:** usar tiles do openstreetmap.org (a política de uso proíbe uso intenso).
- **Depende de:** E04-04 · **RF/RNF:** D19 · **Tamanho:** M

### E04-09 Expansão por município
- **Objetivo:** cumprir a D19/RF-94.
- **Escopo:** consumidor de `listing.published` em `apps/jobs/src/coverage` verifica se o `codigo_ibge` tem cobertura e, se não, enfileira `coverage.expand` (único gatilho); consumidor de `coverage.expand` (prioridade por nº de imóveis aguardando; máximo 10 municípios/dia) dispara `workflow_dispatch` com o código IBGE; workflow roda E04-01 a E04-06 só para aquele município e chama `POST /api/webhooks/pipeline` (assinado) ao terminar → `coverage.published` → `notify.send` para corretores com imóveis em 2D e purge das vitrines afetadas.
- **Entrega esperada:** teste de ponta a ponta com 1 município fora do ABC publicado em < 24 h; fila respeita o limite diário.
- **Não fazer:** gerar estado inteiro antecipadamente.
- **Depende de:** E04-06, E02-06, E11-04 (para o aviso) · **RF/RNF:** RF-94, D19 · **Tamanho:** M

### E04-10 Atualização mensal
- **Objetivo:** dados frescos sem trabalho manual.
- **Escopo:** cron mensal reprocessa todos os municípios cobertos e a base Brasil; relatório de diferenças (nº de prédios) no PR automático.
- **Entrega esperada:** execução agendada com relatório.
- **Não fazer:** atualização mais frequente que mensal.
- **Depende de:** E04-09 · **Tamanho:** S

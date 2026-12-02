# E07 — Vitrine pública

Milestone: **M1** · Trilha: **B (Vitrine)** · Área de código: `apps/web/src/routes/(vitrine)`, `apps/web/src/features/vitrine`, `apps/web/src/server/vitrine`
Referências no PRD: §6.1, §6.3, §6.4, §7.1, §7.2, §8, §8.1, D3, D8, D20, D21, RF-01 a RF-07, RF-20, RF-30 a RF-36, RF-60

**Objetivo:** a vitrine do corretor: mapa 3D com a carteira, lista sincronizada, ficha completa e caminho curto até o contato, em desktop e celular.
**Escopo:** layout, lista e filtros, ficha, entorno, localização por nível, sol, perfil, demonstração, fallback sem WebGL, cache de edge, eventos de uso.
**Entrega esperada:** fluxos 7.1 e 7.2 completos com dados do seed (contato usa stubs até o E11); metas da §9.7 e checklist de UX (§8.1) aprovados.
**Não fazer:** captura real de leads e notificações (E11); página SSR de SEO e OG (E08); portal regional (V2); comparador e buscas salvas (V2, D20).

---

### E07-01 Layout e cabeçalho
- **Objetivo:** estrutura da vitrine sobre o mapa.
- **Escopo:** cabeçalho flutuante com logo/nome, foto e **CRECI destacado** (≥ 25% do tamanho do nome; F do responsável e J da imobiliária quando houver); lista flutuante à esquerda (desktop) / BottomSheet com carrossel (celular); controles do mapa; selo "Exemplo" no modo demonstração.
- **Entrega esperada:** layout em 1440, 1024, 768 e 375 px sem sobreposição; CRECI visível em todas as larguras.
- **Não fazer:** subtítulos e textos longos (DESIGN.md).
- **Depende de:** E03-03, E05-02, E01-06 · **RF/RNF:** RF-02, RF-03, RF-06, RF-15 · **Tamanho:** M

### E07-02 Lista e filtros
- **Objetivo:** achar o imóvel em segundos.
- **Escopo:** cards (capa, finalidade, bairro, preço, área, quartos, vagas, selo vendido/alugado); filtros RF-20 serializados na URL; mapa e lista sincronizados (hover, seleção, esmaecer); ordenação por relevância/preço/área; estados vazio/erro/carregando.
- **Entrega esperada:** aplicar filtro atualiza lista e mapa em < 100 ms com 500 imóveis; URL com filtros reabre igual.
- **Não fazer:** busca por texto livre (V2).
- **Depende de:** E07-01, E05-04, E02-06 · **RF/RNF:** RF-04, RF-05, RF-20 · **Tamanho:** M

### E07-03 Ficha do imóvel
- **Objetivo:** tudo o que o visitante precisa para decidir falar com o corretor.
- **Escopo:** galeria (miniaturas, tela cheia, teclado, deslizar, legenda do cômodo); preço, condomínio, IPTU anual e mensal, área útil/total, quartos/suítes, banheiros, vagas, andar/pavimentos, ano, pet, mobiliado, características, código; link de tour/vídeo incorporado ou externo (D20); ações WhatsApp, visita, girar em volta e espaço para o botão Compartilhar (implementado no E08-04); selo e ausência de contato quando vendido/alugado (D21); selo "Reservado" com preço e contato mantidos; corretor responsável com CRECI.
- **Entrega esperada:** ficha abre em < 150 ms a partir do clique (dados já em cache); LCP da foto principal < 2 s em 4G.
- **Não fazer:** descrição longa sem limite (máx. 600 caracteres, RF-75).
- **Depende de:** E07-01, E03-03 · **RF/RNF:** RF-30, RF-32, RF-34, RF-36, RF-45, D21 · **Tamanho:** L

### E07-04 Entorno
- **Objetivo:** distâncias reais e honestas.
- **Escopo:** consumidor de `listing.published` e `poi.updated` grava `listing_nearby` (KNN no PostGIS, o mais próximo de cada categoria); endpoint `nearby` lê dessa tabela; até 6 categorias no nível exato; rótulo "linha reta"; tempo a pé (distância × 1,3 / 80 m/min); nos níveis rua/aproximada: múltiplos de 250 m e no máximo 3 categorias.
- **Entrega esperada:** testes cobrindo arredondamento por nível; nenhuma distância em texto livre do anúncio.
- **Não fazer:** rotas reais de caminhada.
- **Depende de:** E04-05, E02-04 · **RF/RNF:** RF-31 · **Tamanho:** S

### E07-05 Localização por nível
- **Objetivo:** mostrar o que o corretor permitiu.
- **Escopo:** exata → coordenadas (WGS84/UTM) e altitude "≈ x m (modelo de terreno 30 m)"; rua → rua e bairro; aproximada → bairro e círculo; botão "Ver localização exata" chama o fluxo do E11-03 (stub até lá).
- **Entrega esperada:** teste de que o HTML e as respostas públicas não contêm coordenada exata nem número (RNF-20).
- **Não fazer:** chamar a coordenada de "oficial".
- **Depende de:** E07-03, E02-04 · **RF/RNF:** RF-33, RNF-20 · **Tamanho:** S

### E07-06 Sol na ficha
- **Objetivo:** insolação como argumento de venda.
- **Escopo:** controle de data e hora (padrão agora), botão "Ver o dia inteiro" (anima 6h–19h), integra com E05-09 e E06-03.
- **Entrega esperada:** controle acessível por teclado; anima a ≥ 30 fps.
- **Não fazer:** cálculo de horas de sol por cômodo.
- **Depende de:** E05-09 · **RF/RNF:** RF-35 · **Tamanho:** S

### E07-07 Perfil e demonstração
- **Objetivo:** confiança no corretor; vitrine de exemplo para vender o produto.
- **Escopo:** modal/tela de perfil (nome, foto, CRECI, bio ≤ 280, bairros, contatos, redes); organização de demonstração com selo "Exemplo".
- **Entrega esperada:** demonstração pública acessível pelo site de vendas.
- **Não fazer:** avaliações de clientes.
- **Depende de:** E07-01 · **RF/RNF:** RF-06, RF-60 · **Tamanho:** S

### E07-08 Sem WebGL e cidades sem 3D
- **Objetivo:** ninguém fica sem ver os imóveis.
- **Escopo:** sem WebGL 2 → lista + fichas e aviso de uma linha (RF-07); imóvel em município sem cobertura 3D → mapa 2D com base Brasil e etiqueta "3D em preparação".
- **Entrega esperada:** testes com WebGL desligado e com município fora da cobertura.
- **Não fazer:** mapa estático gerado no servidor.
- **Depende de:** E07-02, E04-08 (S3) · **RF/RNF:** RF-07, D19 · **Tamanho:** S

### E07-09 Cache de edge e invalidação
- **Objetivo:** vitrine rápida para qualquer volume de visitas sem tocar no banco.
- **Escopo:** carteira GeoJSON e dados de ficha cacheados no edge com tag por organização; purge por tag no evento `listing.changed`.
- **Entrega esperada:** p95 de resposta da carteira < 80 ms com cache; alteração no painel visível na vitrine em < 30 s.
- **Não fazer:** cache de respostas com dados privados.
- **Depende de:** E02-06 · **RF/RNF:** RNF-03 · **Tamanho:** S

### E07-10 Eventos de uso da vitrine
- **Objetivo:** base das estatísticas do corretor (RF-62) sem cookies.
- **Escopo:** endpoint `POST /api/v1/events` recebe `vitrine_view`, `listing_open`, `contact_click`, `share` e agrega em `usage_daily` por organização/imóvel/dia, sem identificar o visitante; os mesmos eventos vão ao PostHog sem cookies.
- **Entrega esperada:** contagens batendo com testes ponta a ponta.
- **Não fazer:** pixels de anúncio de terceiros (RNF-72).
- **Depende de:** E01-04 · **RF/RNF:** RF-62, RNF-72 · **Tamanho:** S

### E07-11 Estados da vitrine conforme a conta
- **Objetivo:** a vitrine pública sempre coerente com a situação da conta (RF-01, RF-80, RF-83, D21).
- **Escopo:** telas para `em_validacao` (só o dono vê, com faixa "aguardando validação do CRECI"), `inadimplente` após D+10, `cancelada` após o fim do período e `suspensa` (visitante vê "Vitrine indisponível no momento", sem imóveis; páginas de imóvel respondem 404/410 para buscadores); organizações `beta` nunca são pausadas por cobrança; o middleware do E01 decide o estado, este item fornece as telas.
- **Entrega esperada:** testes para cada estado, incluindo o dono vendo a vitrine em validação.
- **Não fazer:** apagar ou esconder dados no painel.
- **Depende de:** E07-01, E01-06 · **RF/RNF:** RF-01, RF-80, RF-83 · **Tamanho:** S

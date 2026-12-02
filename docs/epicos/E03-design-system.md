# E03 — Design system (Samara adaptado)

Milestone: **M0** (base) e **M1** (superfícies) · Trilha: **E (Plataforma)** · Área de código: `packages/ui`
Referências no PRD: DESIGN.md, STYLE-REFERENCE.md, §8 e §8.1 (telas e princípios de UX), D18, RNF-40, RNF-41

**Objetivo:** que vitrine, painel, admin e site usem as mesmas peças, com o visual aprovado (fundo #fefefe, cards brancos, painéis flutuantes, títulos grandes e leves, azul #0096f7 só para ação, raio 12 px) e acessibilidade embutida.
**Escopo:** tokens, tipografia, primitivos, superfícies (painel flutuante, gaveta, folha inferior, modal, galeria), estados, catálogo de componentes.
**Entrega esperada:** catálogo navegável (Ladle) com cada componente em todos os estados, incluindo conteúdo longo, teclado e `prefers-reduced-motion`.
**Não fazer:** componentes de domínio (card de imóvel, ficha) — esses ficam nos épicos de produto usando estes primitivos; tema por cliente (fora do MVP, RF-61); modo escuro (decisão de visual único claro).

---

### E03-01 Tokens e tipografia
- **Objetivo:** valores do DESIGN.md em variáveis únicas.
- **Escopo:** CSS custom properties (cores, raios 12/18/24, sombras curtas, espaçamentos do guia); Plus Jakarta Sans servida do nosso domínio (woff2 300/400/500/600, `font-display: swap`, subset latino); escala tipográfica do guia (títulos peso 300 com tracking negativo; números tabulares).
- **Entrega esperada:** página de tokens no catálogo; nenhuma cor literal fora dos tokens (regra de lint).
- **Não fazer:** carregar fonte do Google em produção (privacidade e desempenho).
- **Depende de:** E01-01 · **RF/RNF:** D18 · **Tamanho:** S

### E03-02 Primitivos
- **Objetivo:** peças básicas acessíveis.
- **Escopo:** Button (primário azul, secundário, fantasma em pílula), SegmentedControl, Chip, Input/Select/Textarea/Checkbox com estado de erro, Card, Tag com ponto (venda preto, locação Evergreen), Toast, Skeleton, Spinner, Tooltip; base Radix UI.
- **Entrega esperada:** cada primitivo com testes de teclado e leitor de tela (axe sem violações).
- **Não fazer:** variantes não previstas no guia.
- **Depende de:** E03-01 · **RF/RNF:** RNF-40, RNF-41 · **Tamanho:** M

### E03-03 Superfícies flutuantes
- **Objetivo:** os contêineres que ficam sobre o mapa.
- **Escopo:** FloatingPanel, SideDrawer (desktop, 460 px), BottomSheet (celular, alturas 25/60/95% com arrasto e inércia), Modal, Lightbox (deslizar, teclado, zoom por pinça), carrossel horizontal.
- **Entrega esperada:** BottomSheet a 60 fps num Android intermediário; foco preso e devolvido corretamente em Modal/Drawer.
- **Não fazer:** lógica de mapa dentro das superfícies.
- **Depende de:** E03-02 · **RF/RNF:** RF-02, RF-30 · **Tamanho:** M

### E03-04 Estados e padrões de conteúdo
- **Objetivo:** nenhuma tela inventa seu próprio vazio, erro ou carregamento.
- **Escopo:** EmptyState, ErrorState (com "Tentar de novo"), OfflineBanner, NoPermission; regras de texto (títulos grandes, sem subtítulos, sem parágrafos longos); truncamento e quebra para nomes e endereços longos.
- **Entrega esperada:** catálogo com exemplos de conteúdo longo e curto.
- **Não fazer:** textos específicos de cada tela (vêm dos épicos).
- **Depende de:** E03-02 · **RF/RNF:** RF-05 · **Tamanho:** S

### E03-05 Ícones
- **Objetivo:** um conjunto único.
- **Escopo:** Lucide (licença ISC) com tamanho e traço padronizados; ícones de casa/apartamento para pins exportados também como sprite para o MapLibre (usado por E05-04).
- **Entrega esperada:** componente `Icon` e sprite `pins.png/json` gerado no build.
- **Não fazer:** ilustrações decorativas.
- **Depende de:** E03-01 · **Tamanho:** S

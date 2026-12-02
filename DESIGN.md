# DESIGN.md — Imobiliary

## Product
Portfólio para corretores e imobiliárias. O corretor cria um perfil e cadastra imóveis (venda/locação) com coordenadas reais. O visitante navega num mapa 3D com relevo e ruas reais, clica no imóvel destacado no mapa e vê fotos, ficha técnica e contato.
- Ação principal do visitante: clicar num imóvel → ver detalhes → falar com o corretor.
- Ação principal do corretor: cadastrar imóvel marcando o ponto no mapa.

## Audience and voice
- Visitante: comprador/inquilino, começando pelo Grande ABC (SP); desktop primeiro, celular em 3D leve.
- Corretor/imobiliária: quer uma vitrine própria que pareça premium sem esforço.
- Voz: português do Brasil, direta, sem jargão de classificados. Números claros (R$, m², quartos).

## Mood
Claro e limpo, "maquete arquitetônica ao sol" (guia Samara). O mapa é o protagonista; painéis flutuantes brancos com sombra simples por cima. Títulos grandes e leves, sem subtítulos nem textos longos.

## Brand
- Base: guia Samara (STYLE-REFERENCE.md), adaptado.
- Cores: fundo e painéis #fefefe, cards só branco #ffffff, texto preto #000, secundário #666; azul #0096f7 é a única cor de ação (botões, seleção, imóveis clicáveis no 3D); Evergreen #375033 marca locação e áreas verdes.
- Tipografia: Plus Jakarta Sans (substituta da Regola), títulos em peso 300 com tracking negativo; números tabulares.
- Forma: raio 12px (botões, cards, inputs), 24px em pílulas, 18px nos painéis grandes; sombras curtas e suaves.
- Marca do produto: Imobiliary (logo a criar). Nas vitrines, a marca é a do corretor/imobiliária.

## References
- (assumed) Apple Maps 3D: take o relevo suave e iluminação natural; avoid nada específico.
- (assumed) Airbnb listing: take a galeria + ficha clara; avoid excesso de badges.

## Constraints
- Em caso de conflito, o PRD (docs/PRD.md) prevalece sobre este brief. Decisões do protótipo que o PRD substituiu: relevo 1,6× → 1,4× (desktop) / 1,2× (celular); ruas como fitas three.js → camada `line` do MapLibre; coordenadas "oficiais" → "WGS84 ≈ SIRGAS 2000".
- Região: Grande ABC inteiro no lançamento; outras cidades ganham 3D por município sob demanda (PRD D19).
- Dados reais: ruas do OpenStreetMap, contornos de prédios do Overture, relevo ANADEM; coordenadas WGS84 ≈ SIRGAS 2000 (sem chamar de "oficiais").
- Produto: MapLibre + camada three.js no foco (PRD D1). Protótipo atual: three.js puro, só Santo André.
- Funcionar em celular (largura 375px).
- Nunca parecer: portal poluído (banners, selos), jogo/cartoon (cores saturadas, low-poly), template genérico de imobiliária.

## Decisions log
- 2026-12-02 — Região Grande ABC (Santo André) — escolha do usuário.
- 2026-12-02 — Estilo claro e limpo — escolha do usuário.
- 2026-12-02 — Evitar: portal poluído, cartoon, template genérico — escolha do usuário.
- 2026-12-02 — Ruas como fitas 3D sobre o relevo (não textura) — ficam nítidas em qualquer zoom.
- 2026-12-02 — Relevo com exagero vertical de 1,6× (opção 3×) — em 1× as ladeiras de Santo André quase não aparecem.
- 2026-12-02 — Telhados cerâmicos dessaturados nas casas — detalhe regional sem cair no cartoon.
- 2026-12-02 — Coordenadas em SIRGAS 2000/WGS84 + UTM 23S + altitude e declividade. Revisado no PRD: rótulo sem "oficial", altitude com "≈" e fonte.
- 2026-12-02 — Simulador de sol (2/dez) — insolação é argumento de venda real.
- 2026-12-02 — Guia de estilo Samara aplicado ao protótipo — decisão do usuário.
- 2026-12-02 — Fundo #fefefe (não o Parchment #fdfdf7 do guia) e cards só brancos — pedido do usuário.
- 2026-12-02 — Painéis flutuantes com sombra simples; títulos grandes; sem subtítulos, descrições longas e notas — pedido do usuário.
- 2026-12-02 — Venda = ponto preto, locação = ponto Evergreen; azul reservado para ação e seleção — o guia pede uma cor de ação só.
- 2026-12-02 — Cena 3D neutralizada (prédios quase brancos, telhados cerâmicos bem suaves, árvores Evergreen, imóveis em azul claro) — combinar com a paleta contida.
- 2026-12-02 — Celular: ficha ocupa os 60% de baixo e a câmera desloca o alvo para o prédio aparecer em cima.

- 2026-12-02 — Plus Jakarta Sans definitiva (sem licenciar a Regola) — decisão do usuário (PRD D18).
- 2026-12-02 — Nome do produto: Imobiliary — decisão do usuário (PRD D16).
- 2026-12-02 — Demonstração mantém corretora e imóveis fictícios com selo "Exemplo" e fotos Unsplash creditadas; no produto as fotos são do corretor (PRD RF-06).

## Open questions
- Nenhuma. Decisões de produto e engenharia estão em docs/PRD.md, seção 0.

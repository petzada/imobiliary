# DESIGN.md — Portfólio imobiliário com mapa 3D

## Product
Portfólio para corretores e imobiliárias. O corretor cria um perfil e cadastra imóveis (venda/locação) com coordenadas reais. O visitante navega num mapa 3D com relevo e ruas reais, clica no imóvel destacado no mapa e vê fotos, ficha técnica e contato.
- Ação principal do visitante: clicar num imóvel → ver detalhes → falar com o corretor.
- Ação principal do corretor: cadastrar imóvel marcando o ponto no mapa.

## Audience and voice
- Visitante: comprador/inquilino do Grande ABC (SP), desktop e celular. (assumed)
- Corretor/imobiliária: quer uma vitrine própria que pareça premium sem esforço.
- Voz: português do Brasil, direta, sem jargão de classificados. Números claros (R$, m², quartos).

## Mood
Claro e limpo, "maquete arquitetônica ao sol" (guia Samara). O mapa é o protagonista; painéis flutuantes brancos com sombra simples por cima. Títulos grandes e leves, sem subtítulos nem textos longos.

## Brand
- Base: guia Samara (STYLE-REFERENCE.md), adaptado.
- Cores: fundo e painéis #fefefe, cards só branco #ffffff, texto preto #000, secundário #666; azul #0096f7 é a única cor de ação (botões, seleção, imóveis clicáveis no 3D); Evergreen #375033 marca locação e áreas verdes.
- Tipografia: Plus Jakarta Sans (substituta da Regola), títulos em peso 300 com tracking negativo; números tabulares.
- Forma: raio 12px (botões, cards, inputs), 24px em pílulas, 18px nos painéis grandes; sombras curtas e suaves.
- Sem logo definido — usar marca de exemplo do corretor. (assumed)

## References
- (assumed) Apple Maps 3D: take o relevo suave e iluminação natural; avoid nada específico.
- (assumed) Airbnb listing: take a galeria + ficha clara; avoid excesso de badges.

## Constraints
- Região real: Grande ABC — Santo André (centro / Bairro Jardim / Parque Celso Daniel).
- Dados reais: ruas e prédios do OpenStreetMap, relevo de elevação real (AWS Terrain / SRTM), coordenadas WGS84 exibidas.
- Three.js. Funcionar em celular (largura 375px).
- Nunca parecer: portal poluído (banners, selos), jogo/cartoon (cores saturadas, low-poly), template genérico de imobiliária.

## Decisions log
- 2026-12-02 — Região Grande ABC (Santo André) — escolha do usuário.
- 2026-12-02 — Estilo claro e limpo — escolha do usuário.
- 2026-12-02 — Evitar: portal poluído, cartoon, template genérico — escolha do usuário.
- 2026-12-02 — Ruas como fitas 3D sobre o relevo (não textura) — ficam nítidas em qualquer zoom.
- 2026-12-02 — Relevo com exagero vertical de 1,6× (opção 3×) — em 1× as ladeiras de Santo André quase não aparecem.
- 2026-12-02 — Telhados cerâmicos dessaturados nas casas — detalhe regional sem cair no cartoon.
- 2026-12-02 — Coordenadas em SIRGAS 2000/WGS84 + UTM 23S + altitude e declividade — é o que matrícula georreferenciada usa.
- 2026-12-02 — Simulador de sol (2/dez) — insolação é argumento de venda real.
- 2026-12-02 — Guia de estilo Samara aplicado ao protótipo — decisão do usuário.
- 2026-12-02 — Fundo #fefefe (não o Parchment #fdfdf7 do guia) e cards só brancos — pedido do usuário.
- 2026-12-02 — Painéis flutuantes com sombra simples; títulos grandes; sem subtítulos, descrições longas e notas — pedido do usuário.
- 2026-12-02 — Venda = ponto preto, locação = ponto Evergreen; azul reservado para ação e seleção — o guia pede uma cor de ação só.
- 2026-12-02 — Cena 3D neutralizada (prédios quase brancos, telhados cerâmicos bem suaves, árvores Evergreen, imóveis em azul claro) — combinar com a paleta contida.
- 2026-12-02 — Celular: ficha ocupa os 60% de baixo e a câmera desloca o alvo para o prédio aparecer em cima.

## Open questions
- Nome/marca real do corretor para o protótipo?
- Licenciar a fonte Regola ou manter a Plus Jakarta Sans?
- Fotos reais dos imóveis (protótipo usa fotos de exemplo).

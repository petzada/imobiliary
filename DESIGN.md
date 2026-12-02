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
Claro e limpo. O mapa é o protagonista; a interface fica discreta por cima, como vidro fosco claro. Confiável, calmo, preciso.

## Brand
- Cores: neutros claros quentes + um acento (verde-petróleo) para ação e imóveis de venda; âmbar para locação. (assumed)
- Tipografia: Inter (interface) + Fraunces só para títulos de imóvel. (assumed)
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
- 2026-12-02 — Guia de estilo Samara adicionado ao repositório como referência (ainda não aplicado ao protótipo).
- 2026-12-02 — Celular: ficha ocupa os 60% de baixo e a câmera desloca o alvo para o prédio aparecer em cima.

## Open questions
- Adotar o guia de estilo Samara (STYLE-REFERENCE.md) no protótipo? Ele conflita com as escolhas atuais: azul #0096f7 como única cor de ação (hoje verde-petróleo/âmbar), fundo #fdfdf7, fonte Regola/Plus Jakarta Sans (hoje Inter + Fraunces), raio 12px.
- Nome/marca real do corretor para o protótipo?
- Cores e fontes definitivas (hoje assumidas).
- Fotos reais dos imóveis (protótipo usa fotos de exemplo).

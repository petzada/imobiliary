# Progresso da execução

- Milestone atual: **execução pausada em 2026-12-02**; M0 concluído, M1 e M2 em andamento
- Épicos com trabalho fora da main: E10, E12, E15, E16
- Próximo passo: seguir `docs/execucao/HANDOFF.md`
- Banco: Neon `imobiliary-dev` (`bold-sky-14955544`)
- Remoto: https://github.com/petzada/imobiliary

Status: pendente · na main · parcial na main · fora da main (no épico ou PR aberto)

## E01 — Fundação do repositório, deploy e observabilidade

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E01-01 Monorepo e padrões de código | na main | [#1](https://github.com/petzada/imobiliary/pull/1), [#2](https://github.com/petzada/imobiliary/pull/2) | |  |
| E01-02 App TanStack Start no Cloudflare Workers | na main | [#8](https://github.com/petzada/imobiliary/pull/8), [#9](https://github.com/petzada/imobiliary/pull/9) | |  |
| E01-03 CI/CD com preview por pull request | na main | [#33](https://github.com/petzada/imobiliary/pull/33), [#35](https://github.com/petzada/imobiliary/pull/35) | | verify local |
| E01-04 Observabilidade base | na main | [#38](https://github.com/petzada/imobiliary/pull/38), [#39](https://github.com/petzada/imobiliary/pull/39) | | Sentry/PostHog só falsos |
| E01-05 Worker de tiles (PMTiles) | na main | [#6](https://github.com/petzada/imobiliary/pull/6), [#9](https://github.com/petzada/imobiliary/pull/9) | |  |
| E01-06 Resolução de organização pelo domínio | na main | [#24](https://github.com/petzada/imobiliary/pull/24), [#28](https://github.com/petzada/imobiliary/pull/28) | |  |
| E01-07 Disponibilidade e alertas (milestone M4) | pendente |  | |  |

## E02 — Banco de dados e contratos

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E02-01 Esquema e migrações | na main | [#10](https://github.com/petzada/imobiliary/pull/10), [#13](https://github.com/petzada/imobiliary/pull/13) | |  |
| E02-02 Isolamento por organização (RLS) | na main | [#20](https://github.com/petzada/imobiliary/pull/20), [#27](https://github.com/petzada/imobiliary/pull/27), [#22](https://github.com/petzada/imobiliary/pull/22) | |  |
| E02-03 Contratos de entidades (Zod) | na main | [#3](https://github.com/petzada/imobiliary/pull/3), [#13](https://github.com/petzada/imobiliary/pull/13) | |  |
| E02-04 Localização pública por nível | na main | [#21](https://github.com/petzada/imobiliary/pull/21), [#36](https://github.com/petzada/imobiliary/pull/36) | | correções da revisão aplicadas |
| E02-05 Seed de demonstração e fixtures | na main | [#31](https://github.com/petzada/imobiliary/pull/31), [#32](https://github.com/petzada/imobiliary/pull/32) | |  |
| E02-06 Contratos de API, server functions e eventos | na main | [#14](https://github.com/petzada/imobiliary/pull/14) | | contratos congelados |
| E02-07 Backup diário e restauração | na main | [#41](https://github.com/petzada/imobiliary/pull/41), [#70](https://github.com/petzada/imobiliary/pull/70), [#101](https://github.com/petzada/imobiliary/pull/101) | | banco de teste local (ADR 0004) |

## E03 — Design system (Samara adaptado)

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E03-01 Tokens e tipografia | na main | [#4](https://github.com/petzada/imobiliary/pull/4), [#12](https://github.com/petzada/imobiliary/pull/12) | |  |
| E03-02 Primitivos | na main | [#11](https://github.com/petzada/imobiliary/pull/11), [#12](https://github.com/petzada/imobiliary/pull/12) | |  |
| E03-03 Superfícies flutuantes | na main | [#23](https://github.com/petzada/imobiliary/pull/23) | |  |
| E03-04 Estados e padrões de conteúdo | na main | [#25](https://github.com/petzada/imobiliary/pull/25) | |  |
| E03-05 Ícones | na main | [#19](https://github.com/petzada/imobiliary/pull/19), [#67](https://github.com/petzada/imobiliary/pull/67) | | ícones um a um |

## E04 — Pipeline de dados do mapa

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E04-00 Build manual de Santo André (para a prova técnica) | na main | [#50](https://github.com/petzada/imobiliary/pull/50), [#53](https://github.com/petzada/imobiliary/pull/53) | |  |
| E04-01 Recorte OSM por município | na main | [#44](https://github.com/petzada/imobiliary/pull/44), [#46](https://github.com/petzada/imobiliary/pull/46) | |  |
| E04-02 Prédios Overture com altura | na main | [#56](https://github.com/petzada/imobiliary/pull/56), [#61](https://github.com/petzada/imobiliary/pull/61) | |  |
| E04-03 Relevo | na main | [#62](https://github.com/petzada/imobiliary/pull/62), [#61](https://github.com/petzada/imobiliary/pull/61) | | Copernicus (P7) |
| E04-04 Perfil Planetiler (base e prédios) | na main | [#66](https://github.com/petzada/imobiliary/pull/66), [#110](https://github.com/petzada/imobiliary/pull/110) | |  |
| E04-05 Pontos de interesse, ruas, bairros e árvores | na main | [#69](https://github.com/petzada/imobiliary/pull/69), [#110](https://github.com/petzada/imobiliary/pull/110) | |  |
| E04-06 Publicação versionada e cobertura | na main | [#72](https://github.com/petzada/imobiliary/pull/72), [#110](https://github.com/petzada/imobiliary/pull/110) | |  |
| E04-07 Primeiro build do ABC | parcial na main | [#77](https://github.com/petzada/imobiliary/pull/77), [#110](https://github.com/petzada/imobiliary/pull/110) | | v0 publicado; versão final no fim do M1 |
| E04-08 Base 2D do Brasil | na main | [#94](https://github.com/petzada/imobiliary/pull/94), [#110](https://github.com/petzada/imobiliary/pull/110) | |  |
| E04-09 Expansão por município | pendente |  | |  |
| E04-10 Atualização mensal | pendente |  | |  |

## E05 — Motor do mapa (MapLibre)

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E05-01 Prova técnica (gate do M0) | na main | [#68](https://github.com/petzada/imobiliary/pull/68), [#84](https://github.com/petzada/imobiliary/pull/84) | | gate: híbrido |
| E05-02 Componente `<MapView>` | na main | [#79](https://github.com/petzada/imobiliary/pull/79), [#102](https://github.com/petzada/imobiliary/pull/102) | |  |
| E05-03 Estilo "maquete ao sol" | na main | [#99](https://github.com/petzada/imobiliary/pull/99), [#109](https://github.com/petzada/imobiliary/pull/109) | | aprovação visual na E20-06 |
| E05-04 Camada de imóveis e agrupamento | na main | [#91](https://github.com/petzada/imobiliary/pull/91), [#102](https://github.com/petzada/imobiliary/pull/102) | | 60 fps não provados |
| E05-05 Câmera | na main | [#91](https://github.com/petzada/imobiliary/pull/91), [#102](https://github.com/petzada/imobiliary/pull/102) | |  |
| E05-06 Destaque do prédio do imóvel | parcial na main | [#105](https://github.com/petzada/imobiliary/pull/105), [#109](https://github.com/petzada/imobiliary/pull/109) | | falta ajustar buildingRef do seed (E02) |
| E05-07 Controles e HUD | pendente |  | |  |
| E05-08 Perfis de qualidade e modo celular | pendente |  | |  |
| E05-09 Sol | pendente |  | |  |
| E05-10 Seletor de local para o painel | pendente |  | |  |

## E06 — Camada de imersão (three.js) e marcos 3D

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E06-01 Camada customizada e sincronização | pendente |  | |  |
| E06-02 Prédios do foco em worker | pendente |  | |  |
| E06-03 Luz, sombra e oclusão | pendente |  | |  |
| E06-04 Fachadas procedurais | pendente |  | |  |
| E06-05 Árvores | pendente |  | |  |
| E06-06 Pipeline de marcos (Blender → GLB) | na main | [#18](https://github.com/petzada/imobiliary/pull/18), [#47](https://github.com/petzada/imobiliary/pull/47) | |  |
| E06-07 Modelagem dos 14 marcos | na main | [#34](https://github.com/petzada/imobiliary/pull/34), [#42](https://github.com/petzada/imobiliary/pull/42), [#47](https://github.com/petzada/imobiliary/pull/47) | | 5 marcos para conferência humana |
| E06-10 Carregador de marcos no mapa | pendente |  | |  |
| E06-08 Qualidade adaptativa e renderização sob demanda | pendente |  | |  |
| E06-09 Transições | pendente |  | |  |

## E07 — Vitrine pública

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E07-01 Layout e cabeçalho | na main | [#98](https://github.com/petzada/imobiliary/pull/98), [#111](https://github.com/petzada/imobiliary/pull/111) | | LCP celular 2,54 s > 2,5 s |
| E07-02 Lista e filtros | na main | [#100](https://github.com/petzada/imobiliary/pull/100), [#111](https://github.com/petzada/imobiliary/pull/111) | | filtro no celular lento com 500 imóveis |
| E07-03 Ficha do imóvel | pendente |  | |  |
| E07-04 Entorno | pendente |  | |  |
| E07-05 Localização por nível | pendente |  | |  |
| E07-06 Sol na ficha | pendente |  | |  |
| E07-07 Perfil e demonstração | pendente |  | |  |
| E07-08 Sem WebGL e cidades sem 3D | pendente |  | |  |
| E07-09 Cache de edge e invalidação | na main | [#54](https://github.com/petzada/imobiliary/pull/54), [#60](https://github.com/petzada/imobiliary/pull/60) | |  |
| E07-10 Eventos de uso da vitrine | na main | [#64](https://github.com/petzada/imobiliary/pull/64), [#60](https://github.com/petzada/imobiliary/pull/60) | |  |
| E07-11 Estados da vitrine conforme a conta | pendente |  | |  |

## E08 — SEO e compartilhamento

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E08-01 Página SSR do imóvel | pendente |  | |  |
| E08-02 Imagem de prévia (OG) | pendente |  | |  |
| E08-03 Sitemap, robots e canônico | pendente |  | |  |
| E08-04 Deep link e compartilhar | pendente |  | |  |

## E09 — Autenticação, organizações e onboarding

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E09-01 Autenticação | na main | [#29](https://github.com/petzada/imobiliary/pull/29), [#49](https://github.com/petzada/imobiliary/pull/49) | |  |
| E09-02 Organizações e papéis | na main | [#43](https://github.com/petzada/imobiliary/pull/43), [#49](https://github.com/petzada/imobiliary/pull/49) | |  |
| E09-03 Onboarding | na main | [#89](https://github.com/petzada/imobiliary/pull/89), [#108](https://github.com/petzada/imobiliary/pull/108) | |  |
| E09-04 Perfil e marca | pendente |  | |  |
| E09-05 Painel instalável (PWA) | na main | [#58](https://github.com/petzada/imobiliary/pull/58), [#74](https://github.com/petzada/imobiliary/pull/74) | | conferir em aparelho |
| E09-06 Layout do painel e início | na main | [#80](https://github.com/petzada/imobiliary/pull/80), [#108](https://github.com/petzada/imobiliary/pull/108) | |  |

## E10 — Painel: imóveis e fotos

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E10-01 Lista de imóveis | fora da main (no épico) | [#75](https://github.com/petzada/imobiliary/pull/75), [#90](https://github.com/petzada/imobiliary/pull/90) | | orçamento de JS: 120,5 KB |
| E10-02 Etapa 1: localização | pendente |  | |  |
| E10-03 Etapa 2: dados | pendente |  | |  |
| E10-04 Etapa 3: upload de fotos | pendente |  | |  |
| E10-05 Processamento de fotos | pendente |  | |  |
| E10-06 Ciclo de vida e anúncio sempre verdadeiro | fora da main (no épico) | [#81](https://github.com/petzada/imobiliary/pull/81), [#90](https://github.com/petzada/imobiliary/pull/90) | | orçamento de JS |
| E10-07 Etapa 4: revisão e publicação | pendente |  | |  |
| E10-08 Estatísticas do corretor | pendente |  | |  |

## E11 — Leads, visitas e notificações

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E11-01 Contato por WhatsApp | pendente |  | |  |
| E11-02 Pedido de visita | pendente |  | |  |
| E11-03 Desbloqueio da localização exata | pendente |  | |  |
| E11-04 Canal de notificações | na main | [#83](https://github.com/petzada/imobiliary/pull/83), [#85](https://github.com/petzada/imobiliary/pull/85), [#103](https://github.com/petzada/imobiliary/pull/103) | | canais falsos; P5 |
| E11-05 Painel de leads | pendente |  | |  |
| E11-06 Agenda de visitas | pendente |  | |  |
| E11-07 Denúncia de anúncio | pendente |  | |  |

## E12 — Imobiliária (equipe e distribuição)

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E12-01 Convites e assentos | fora da main (PR aberto) | [#93](https://github.com/petzada/imobiliary/pull/93) | | verify falhou 2x sem apontar teste |
| E12-02 Responsável e visibilidade | pendente |  | |  |
| E12-03 Distribuição de leads | pendente |  | |  |

## E13 — Importação e exportação

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E13-01 Importador VRSync | pendente |  | |  |
| E13-02 Importação por URL com sincronização | pendente |  | |  |
| E13-03 Importação por CSV | pendente |  | |  |
| E13-04 Geocodificação e fila de localização | pendente |  | |  |
| E13-05 Feed VRSync de exportação | na main | [#57](https://github.com/petzada/imobiliary/pull/57), [#65](https://github.com/petzada/imobiliary/pull/65) | |  |
| E13-06 Exportação completa da conta | pendente |  | |  |

## E14 — Inteligência artificial

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E14-01 Cliente de IA, fila e teto de custo | na main | [#55](https://github.com/petzada/imobiliary/pull/55), [#73](https://github.com/petzada/imobiliary/pull/73) | |  |
| E14-02 Gerar texto do anúncio | pendente |  | |  |
| E14-03 Fotos inteligentes | pendente |  | |  |
| E14-04 Conjunto de avaliação | na main | [#78](https://github.com/petzada/imobiliary/pull/78), [#104](https://github.com/petzada/imobiliary/pull/104) | |  |

## E15 — Cobrança e conta

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E15-01 Integração Asaas | fora da main (no épico) | [#92](https://github.com/petzada/imobiliary/pull/92) | | conflito; assinar aguarda ADR do CPF/CNPJ |
| E15-02 Teste grátis e conversão | pendente |  | |  |
| E15-03 Inadimplência e reativação | pendente |  | |  |
| E15-04 Tela de plano e cancelamento | pendente |  | |  |
| E15-05 Assentos da imobiliária | pendente |  | |  |

## E16 — Admin e operação

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E16-01 Fila de validação de CRECI | fora da main (PR aberto) | [#95](https://github.com/petzada/imobiliary/pull/95) | | conflito em wrangler.jsonc e db/index.ts |
| E16-02 Organizações | pendente |  | |  |
| E16-03 Acesso de suporte auditado | pendente |  | |  |
| E16-04 Moderação | pendente |  | |  |
| E16-05 Mapa, WhatsApp e custos | pendente |  | |  |
| E16-06 Ajuda ao cliente | pendente |  | |  |

## E17 — Domínios próprios

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E17-01 Cadastro e verificação | pendente |  | |  |
| E17-02 Roteamento e canônico | pendente |  | |  |

## E18 — LGPD e conformidade

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E18-01 Registro de consentimento | na main | [#52](https://github.com/petzada/imobiliary/pull/52), [#59](https://github.com/petzada/imobiliary/pull/59) | | textos provisórios (P2) |
| E18-02 Direitos do titular | pendente |  | |  |
| E18-03 Páginas legais | pendente |  | |  |
| E18-04 Retenção e auditoria | pendente |  | |  |
| E18-05 Checagens legais automáticas | parcial na main | [#40](https://github.com/petzada/imobiliary/pull/40), [#48](https://github.com/petzada/imobiliary/pull/48), [#97](https://github.com/petzada/imobiliary/pull/97) | | regra de texto da IA no M3 |

## E19 — Site de vendas do Imobiliary

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E19-01 Página inicial | pendente |  | |  |

## E20 — Qualidade, revisões e beta

| Issue | Status | PR | Agente/modelo | Observações |
|---|---|---|---|---|
| E20-01 Testes ponta a ponta | pendente |  | |  |
| E20-02 Teste visual do mapa | pendente |  | |  |
| E20-03 Telemetria de performance real | pendente |  | |  |
| E20-04 Laboratório de aparelhos | na main | [#5](https://github.com/petzada/imobiliary/pull/5), [#7](https://github.com/petzada/imobiliary/pull/7) | | aparelhos físicos são tarefa humana |
| E20-05 Revisão de performance (gate de cada milestone) | parcial na main | [#71](https://github.com/petzada/imobiliary/pull/71), [#87](https://github.com/petzada/imobiliary/pull/87) | | M0 conferido; M1 em diante pendente |
| E20-06 Revisão de realismo e imersão (gate do M1 e do M5) | pendente |  | |  |
| E20-07 Revisão de UX (gate de cada milestone com telas) | pendente |  | |  |
| E20-08 Revisão de segurança e privacidade | pendente |  | |  |
| E20-09 Beta com 10 corretores | pendente |  | |  |
| E20-10 Teste de carga (milestone M4) | pendente |  | |  |

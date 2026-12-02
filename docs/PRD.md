# PRD — Imobiliary

> Vitrine digital com mapa 3D interativo para corretores autônomos e imobiliárias, começando pelo Grande ABC.
> Produto: **Imobiliary**. Versão do documento: 1.2 — 2026-12-02 (decisões fechadas; plano de execução em fases, milestones, épicos e issues para agentes em paralelo).
> Documentos relacionados: [DESIGN.md](../DESIGN.md) (brief visual), [STYLE-REFERENCE.md](../STYLE-REFERENCE.md) (guia Samara), protótipo em [prototype/index.html](../prototype/index.html), épicos em [docs/epicos/](epicos/).

### Como este documento está organizado
- **Parte 1 — Produto (seções 0 a 18):** o que construir e por quê: decisões, requisitos (RF/RNF), fluxos, telas, mapa, arquitetura, contratos, banco, infraestrutura, legal, preços, riscos.
- **Parte 2 — Execução (seção 19 e arquivos de épicos):** como entregar: fases, milestones (M0–M6), trilhas paralelas, épicos (E01–E20) e issues, cada um com **objetivo, escopo, entrega esperada e não fazer**, mais revisões obrigatórias de performance, realismo, UX e segurança.
- **Seção 20:** pendências de execução (não há decisões em aberto). **Seção 21:** fontes.

### Como um agente de código usa este PRD
1. Leia a seção 0 (decisões) e a seção 19.6 (convenções para agentes).
2. Pegue uma issue do seu épico em `docs/epicos/`; leia só as seções do PRD citadas no cabeçalho do épico.
3. Trabalhe apenas na área de código do épico; contratos compartilhados só mudam via ADR (19.6).
4. Entregue o que a issue define em "Entrega esperada" e respeite "Não fazer".

Convenções deste documento:
- **RF-xx** = requisito funcional; **RNF-xx** = requisito não funcional; **Dxx** = decisão; **Exx-yy** = issue do épico Exx.
- **[MVP]**, **[V2]**, **[Depois]** = fase de entrega.
- Não resta nenhum item "(a confirmar)": o que não pôde ser verificado virou decisão com plano B ou tarefa de preparação com prazo (seção 20).
- "Deve" = obrigatório; "pode" = opcional.

---

## 0. Registro de decisões

| # | Tema | Decisão | Quem decidiu | Por que | Contra-argumento registrado |
|---|---|---|---|---|---|
| D1 | Motor do mapa | **Híbrido: MapLibre GL JS (base) + camada customizada three.js (foco)** | Usuário | Navegação, ruas, rótulos, LOD e celular prontos no MapLibre; beleza própria (sombras do sol, oclusão, árvores, marcos) só onde a câmera está | Duas tecnologias para sincronizar (câmera e relevo); ganchos de relevo para camadas customizadas ainda experimentais no MapLibre |
| D2 | Fonte dos prédios | **Overture Maps (contornos) + altura do OSM quando existir, senão padrão por tipo** | Usuário | Altura não é o foco; contornos completos nas 7 cidades com custo zero | Torres sem dado de altura ficam com altura genérica |
| D3 | Localização do imóvel | **3 níveis por imóvel (exata, rua, aproximada), padrão aproximada; exata liberada após contato registrado** | Usuário | Resolve o medo de "furação" e gera prova de quem apresentou o imóvel | Perde parte do impacto do "prédio exato" em anúncios aproximados |
| D4 | Escopo público | **Vitrine individual no MVP; portal regional do ABC opt-in na V2** | Usuário | Vende o diferencial sem repetir a dor dos portais (anúncio lado a lado com concorrente) | Sem tráfego próprio no início; o corretor depende de divulgar o link |
| D5 | Hospedagem | **Cloudflare-first** (Workers, R2, Queues, Cloudflare for SaaS) | Usuário | Banda grátis no R2, domínio próprio de cliente nativo, edge no Brasil | Mais configuração; parte do ecossistema ainda imaturo |
| D6 | Banco | **Neon PostgreSQL + PostGIS em `aws-sa-east-1` (São Paulo)**, acessado via Cloudflare Hyperdrive | Usuário | Postgres serverless, branch por ambiente, região SP | Neon em SP não tem storage/functions próprios (cobertos por R2/Workers); plano Launch US$ 0,106/hora de processamento + US$ 0,35/GB-mês |
| D7 | Framework | **TanStack Start (React + TanStack Router) no Cloudflare Workers** | Usuário | Rotas tipadas, Vite, parceiro oficial de hospedagem do Cloudflare, SSR para SEO | Menos exemplos de multi-tenant e OG prontos que Next.js |
| D8 | Celular | **3D leve**: mesmo mapa, sem camada three.js, sem sombras/árvores, pins agrupados | Usuário | O diferencial continua visível sem travar aparelho de entrada | "Uau" menor que no desktop |
| D9 | Cobrança | **Plano fixo mensal por corretor, imóveis ilimitados, sem fidelidade, sem taxa de implantação; imobiliária paga por assento; IA de imagem como extra** | Usuário | Ataca as reclamações recorrentes do setor (lock-in, cobrança surpresa, extras escondidos) | Receita por cliente menor que planos por volume |
| D10 | IA no MVP | **Texto do anúncio + fotos inteligentes** | Usuário | Valor imediato e custo de centavos por anúncio | Busca em linguagem natural fica para quando houver volume (portal) |
| D11 | Autenticação | Better Auth (sessões no Postgres) | Padrão adotado | Roda em Workers, sem custo por usuário/organização (Clerk cobraria por organização) | Mais código nosso que um serviço gerenciado |
| D12 | Pagamentos | Asaas (Pix, boleto e cartão recorrentes, NFS-e) | Padrão adotado | Tarifa fixa baixa em Pix/boleto, régua de cobrança nativa | Stripe tem API melhor, mas tarifas maiores em boleto (R$ 3,45) e Billing +0,7% |
| D13 | WhatsApp do visitante | Visitante fala com o corretor por link `wa.me` com mensagem pronta; sem automação de conversa. (Avisos ao corretor: ver D22) | Padrão adotado | Custo zero; o lead é registrado antes do redirecionamento | Sem chatbot no MVP |
| D14 | Fotos | Originais no R2 + variantes por Cloudflare Images (transformação cacheada) | Padrão adotado | Workers não rodam `sharp`; transformação gerada uma vez por variante | Custo por transformação única (estimativa abaixo) |
| D15 | Importação | Importação de carteira por XML (formato VRSync) e planilha CSV no MVP | Padrão adotado | Reduz o custo de troca vindo de Kenlo, Jetimob, Tecimob etc. (Kenlo integra com 80+ portais; outros sistemas já importam o XML ZAP/VivaReal) | Cada CRM gera XML com variações; exige validação tolerante |
| D16 | Nome | **Imobiliary**; vitrines em `{slug}.imobiliary.com.br` | Usuário | — | Domínio precisa ser registrado (tarefa P1, seção 20) |
| D17 | Preço | **Corretor R$ 149/mês; imobiliária R$ 109 por assento (mínimo 2)** | Usuário | Acima do Tecimob (R$ 129,90) pelo diferencial 3D, sem extras escondidos | Autônomo tem Loft grátis e Tecimob mais barato |
| D18 | Fonte | **Plus Jakarta Sans** (gratuita) | Usuário | Já aplicada, carrega rápido | Menos exclusiva que a Regola |
| D19 | Cobertura | **Aceita imóvel em qualquer cidade do Brasil e expande o 3D automaticamente por município** (até 24 h; 2D enquanto isso; limite diário de cidades) | Usuário | Vitrine única para toda a carteira do corretor | Custo e armazenamento crescem com cada cidade; pipeline mais complexo |
| D20 | Funcionalidades de concorrentes | **MVP: link de tour 3D/vídeo. V2: buscas salvas e alertas, comparador, upload de vídeo próprio** | Padrão adotado (usuário sem preferência) | Link é só um campo; os demais exigem cadastro do visitante, e-mails ou transcodificação | Buscas salvas gerariam recorrência mais cedo |
| D21 | Vendido/alugado | **Selo "Vendido"/"Alugado" por 30 dias, sem preço nem contato; depois sai** | Usuário | Prova social sem parecer anúncio-isca | — |
| D22 | Aviso de lead ao corretor | **WhatsApp via WhatsMiau, a partir de um número da plataforma (nunca o do corretor), com e-mail e notificação do navegador como reserva; camada trocável para a Cloud API oficial** | Usuário | Corretor vive no WhatsApp; lead esfria por e-mail | WhatsMiau é não oficial (sessão tipo WhatsApp Web): risco de bloqueio do número e conflito com os termos do WhatsApp |
| D23 | Lançamentos | **MVP: cada unidade é um imóvel. V2: entidade "empreendimento" (unidades, tabela, estágio da obra) + importação DWV/Órulo** | Usuário | Valida o básico antes | Corretores de lançamento ficam menos atendidos no MVP |
| D24 | Operação | **Fundador valida CRECI na fila do admin (até 1 dia útil, vitrine liberada após aprovação); suporte por chat com resposta em até 1 dia útil** | Usuário | Sem custo fixo antes de receita | Gargalo humano se o volume crescer; rever ao passar de 30 cadastros/semana |
| D25 | Portal V2 | **Sem destaque pago; ordem por relevância ao filtro, distância e qualidade do anúncio** | Usuário | Diferencia dos portais e combate anúncio-isca | Abre mão de receita de destaque |
| D26 | Relevo | **ANADEM v1 (CC BY 4.0 segundo o OpenTopography), Copernicus GLO-30 como reserva** | Padrão adotado | Modelo de terreno sem viés de vegetação, cobre a América do Sul | Licença confirmada só no catálogo do OpenTopography |
| D27 | Limites de IA no plano | **Texto: 100 gerações/mês por assento. Fotos inteligentes: todas as fotos enviadas. Teto de gasto por organização: US$ 3/mês; alerta interno a 80%** | Padrão adotado | Preço por modelo não confirmado na página oficial; o teto protege a margem | Corretor com carteira enorme pode bater o limite de texto |
| D28 | Analytics | **PostHog sem cookies nas vitrines públicas (sem banner); com identificação só no painel logado** | Padrão adotado | Evita banner de cookies no visitante e atende LGPD | Menos atribuição entre sessões do visitante |
| D29 | Marca d'água | **Opcional por organização (logo no canto, 20% de opacidade), desligada por padrão** | Padrão adotado | Recurso do Tecimob; protege fotos contra cópia | Prejudica a estética se mal usada |
| D30 | Marcos 3D no MVP | **14 marcos: 2 por cidade do ABC** (lista na seção 9.4) | Padrão adotado | Reconhecimento local imediato | Tempo de modelagem (~1 dia por marco) |
| D31 | Ajuda ao cliente | **Base de ajuda no painel + link `wa.me` para o WhatsApp de suporte humano (número diferente do de avisos); resposta em até 1 dia útil; sem chat de terceiros** | Padrão adotado | Coerente com D24 (fundador atende) e sem novo suboperador de dados | Sem histórico de atendimento no próprio sistema |
| D32 | Mapa fora da cobertura 3D | **Base 2D do Brasil própria (Planetiler, PMTiles no R2), sem tiles de terceiros** | Padrão adotado | A política de uso do openstreetmap.org proíbe uso intenso; custo próprio é baixo | Um arquivo grande a mais para gerar mensalmente |
| D33 | Execução | **Plano em 7 milestones (M0–M6) e 5 trilhas paralelas; MVP completo em ~9 semanas com agentes em paralelo (contra ~15 sequenciais), beta de 2 semanas, vendas na semana 12** | Padrão adotado | Contratos congelados no M0 permitem paralelismo | Gargalos humanos: revisão de PR, aparelhos físicos, beta e tarefas P1–P7 |
| D34 | Tema visual | **Só tema claro** (visual "maquete ao sol"); sem modo escuro no MVP | Padrão adotado | Coerente com DESIGN.md | Usuários que preferem escuro |

---

## 1. Visão, problema e objetivos

### 1.1 Problema
- Corretores mostram a carteira por WhatsApp (fotos soltas, PDF, link de portal) e por Instagram. Sites de CRM são modelos genéricos e quase não recebem visita.
- Portais colocam o imóvel lado a lado com dezenas de concorrentes, cobram cada vez mais e o lead não pertence ao corretor.
- Compradores reclamam de anúncio-isca ou desatualizado, imóvel duplicado com preços diferentes, fotos enganosas, localização escondida, demora de resposta e medo de golpe.
- Ninguém mostra bem "como é o entorno": ladeira, sol, distância até estação, escola, comércio.

### 1.2 Proposta de valor
- **Para o corretor:** uma vitrine própria, bonita e com cara premium, que vira o melhor link para mandar no WhatsApp e pôr na bio do Instagram. Cadastro rápido marcando o imóvel no mapa, com texto e fotos organizados por IA.
- **Para o visitante:** ver o imóvel no contexto real (relevo, ruas, prédios, sol ao longo do dia, distâncias reais), com informações completas e um corretor identificado (CRECI).

### 1.3 Objetivos e métricas (12 meses)
| Objetivo | Métrica | Meta ano 1 |
|---|---|---|
| Aquisição | Corretores/imobiliárias pagantes no ABC | 300 |
| Ativação | % de contas novas com ≥ 5 imóveis publicados em 7 dias | ≥ 60% |
| Engajamento do visitante | % de sessões que abrem ao menos uma ficha | ≥ 45% |
| Conversão | Leads (WhatsApp, visita) por 100 sessões de vitrine | ≥ 4 |
| Retenção | Churn mensal de contas pagantes | ≤ 3% |
| Qualidade técnica | Mapa interativo em desktop (p75) | ≤ 3 s |
| Custo | Infraestrutura por conta pagante/mês | ≤ R$ 2 |

---

## 2. Perfis e permissões

| Perfil | Quem é | Pode |
|---|---|---|
| **Visitante** | Comprador/inquilino, sem login | Navegar na vitrine, filtrar, abrir fichas, ver fotos, simular sol, falar no WhatsApp, pedir visita |
| **Corretor autônomo** (dono da conta) | CRECI-F, conta individual | Tudo do corretor + gerenciar plano, domínio próprio, perfil público |
| **Admin da imobiliária** | Dono/gestor, CRECI-J | Gerenciar equipe (assentos), distribuir leads, ver todos os imóveis e leads da imobiliária, plano e domínio |
| **Corretor da imobiliária** | CRECI-F vinculado | Cadastrar e editar os próprios imóveis; ver os próprios leads; ver (sem editar) a carteira da imobiliária se o admin permitir |
| **Assistente** [V2] | Sem CRECI, apoio administrativo | Cadastrar/editar imóveis em rascunho; não publica, não vê leads |
| **Admin da plataforma** | Nossa equipe | Suporte (acesso auditado), moderação, planos, pipeline do mapa |

Regras:
- Toda conta pública exige CRECI validado (número + UF + tipo F/J). Não há API pública conhecida: o fundador valida manualmente pela busca pública do CRECI da UF, na fila do admin, em até 1 dia útil (D24, RF-90).
- Isolamento por organização no banco com Row Level Security (seção 11).

---

## 3. Revisão do protótipo: inconsistências, brechas e como o produto resolve

| # | Achado no protótipo | Tipo | Resolução no produto |
|---|---|---|---|
| 1 | Descrição do apartamento do Centro diz "a 650 m da estação", mas o painel calcula 422 m em linha reta; o sobrado da Vila Alpina diz "a 500 m do Parque Celso Daniel", calculado 690 m | Incoerência (risco CDC) | Distâncias só vêm de cálculo (RF-31). A IA de texto recebe as distâncias calculadas e é proibida de inventar números; o corretor é avisado se o texto citar distância diferente da calculada |
| 2 | "Coordenadas oficiais": são centroides de prédios do OSM, não coordenadas cadastrais | Promessa incorreta | Rótulo "Coordenadas (WGS84 ≈ SIRGAS 2000)". Nada de "oficial". Coordenada é a do pin marcado pelo corretor |
| 3 | Altitude mostrada ao metro, vinda de modelo de 30 m | Precisão falsa | Mostrar "≈ 785 m (modelo de terreno 30 m)" |
| 4 | Andar "9º de 12" no anúncio vs. prédio 3D com altura sorteada | Incoerência | Corretor informa nº de pavimentos do prédio; o volume 3D do imóvel usa esse valor (RF-24) |
| 5 | Simulação de sol presa em 2 de dezembro | Lacuna | Data escolhível, padrão hoje (RF-35) |
| 6 | IPTU exibido "/mês" sem convenção | Ambiguidade | Guardar IPTU anual; exibir anual e equivalente mensal |
| 7 | Após remover textos longos, sumiu o aviso "em linha reta" das distâncias | Brecha (CDC) | Rótulo curto obrigatório "linha reta" ao lado da distância |
| 8 | Localização exata sempre exposta, inclusive no código da página | Brecha de segurança | 3 níveis (D3); coordenada exata nunca sai da API pública sem permissão (RNF-20) |
| 9 | Sem URL por imóvel, sem SEO, sem prévia no WhatsApp | Lacuna crítica | Página SSR por imóvel com OG image (RF-12, RF-13) |
| 10 | Cadastro sem editar, excluir, pausar, marcar vendido; fotos de upload perdidas ao recarregar; salvo só no navegador | Lacuna | Ciclo de vida completo do anúncio (RF-40 a RF-48) |
| 11 | Pedido de visita não vai a lugar nenhum; WhatsApp não é clicável; sem consentimento LGPD | Lacuna | Leads reais, consentimento registrado, `wa.me` (RF-50 a RF-56) |
| 12 | CRECI escondido no cabeçalho após o novo estilo | **Brecha legal** (Lei 6.530/78, Res. COFECI 1.065/2007) | CRECI visível na vitrine e em toda ficha, com destaque (RF-15) |
| 13 | Filtro "Quartos" ambíguo; sem faixa de preço, bairro, cidade | Lacuna | Filtros completos (RF-20) |
| 14 | Pins como elementos HTML, um por imóvel | Não escala | Camada `symbol` com agrupamento; HTML só no selecionado (seção 9) |
| 15 | JSON único de 1,9 MB; 7–10 s para abrir | Não escala | Tiles vetoriais PMTiles (seção 9) |
| 16 | Mapa não operável por teclado | Acessibilidade | Lista sincronizada é o caminho acessível completo (RNF-40) |
| 17 | Imóveis e corretora de exemplo sem marcação na vitrine | Risco de confusão | Modo demonstração com selo "Exemplo" |

---

## 4. Concorrência: o que aproveitamos e o que evitamos

### 4.1 Funcionalidades validadas que adotamos
| Funcionalidade | Origem | Evidência | Fase |
|---|---|---|---|
| Localização em 3 níveis | Airbnb (área aproximada até reserva); feed VRSync do ZAP (`displayAddress`: All / Street / Neighborhood) | Docs oficiais | MVP |
| CRECI destacado em todo anúncio | Lei 6.530/78; Res. COFECI 1.065/2007; manual CRECISP | Exigência legal | MVP |
| Exportar feed para ZAP/VivaReal | Grupo OLX (VRSync: título 10–100 caracteres, ≥ 5 fotos, lat/long opcionais) | Especificação oficial | MVP |
| Entorno com distâncias reais (estação, escola, saúde, comércio) | Zillow (busca por escolas/deslocamento), Realtor.com | Releases | MVP |
| Lead direto no WhatsApp do corretor | Tecimob, padrão do mercado | Página de preços | MVP |
| Texto do anúncio por IA | Grupo OLX (Gemini) | Imprensa | MVP |
| Fotos organizadas por cômodo e checagem de qualidade | Prática de portais; mínimo de 5 fotos do VRSync | Especificação | MVP |
| Comparar imóveis | Tecimob (comparador) | Página de preços | V2 |
| Busca em linguagem natural | Zillow (2023/2024), ZAP | Releases | V2 (com portal) |
| Planta/tour 3D e vídeo por link (Matterport, YouTube) | Zillow 3D Home (+49% favoritos, dado da própria Zillow) | Release | MVP (link); planta V2 |
| Buscas salvas e alertas | Zillow | Prática do mercado | V2 |
| Upload de vídeo próprio (vertical) | Feed de vídeos do ZAP | Imprensa | V2 |
| Selo "Vendido" temporário | Prática de vitrines de corretores | — | MVP |
| Marca d'água opcional | Tecimob | Página de preços | MVP |
| Ruído e risco de alagamento | Realtor.com (Noise, Flood Factor) | Imprensa | Depois |
| Decoração virtual com selo "imagem ilustrativa" | Virtual Staging AI etc.; Califórnia AB 723 exige aviso | Preços, lei | V2 (extra pago) |
| Parceria entre corretores (dividir carteira) | Kenlo "comunidade", elogiada no B2B Stack | Avaliações | Depois |
| Sugestão de preço | DataZAP, Grupo OLX | Imprensa | Depois |

### 4.2 Reclamações recorrentes do setor que o produto deve evitar
Fonte: Reclame Aqui, B2B Stack, G2. As notas oficiais do Reclame Aqui de alguns concorrentes não puderam ser lidas automaticamente; os temas de reclamação vêm das páginas de reclamação individuais.

| Reclamação | Como evitamos (requisito) |
|---|---|
| Suporte lento ou inexistente | Ajuda no painel com WhatsApp de suporte e prazo publicado (até 1 dia útil, RNF-60, D31); base de ajuda |
| Cobrança indevida/duplicada após migração | Cobrança via Asaas com conciliação automática; extrato no painel (RF-81) |
| Cancelamento difícil (lock-in) | Cancelar em 2 cliques no painel; exportar carteira completa (RF-46, RF-82) |
| Site instável, falha ao salvar fotos | Upload direto ao R2 com retomada; status por foto (RF-43) |
| Implantação atrasada | Onboarding self-service com importação; vitrine no ar no mesmo dia |
| Promessa comercial ≠ produto | Demo pública real (a vitrine de exemplo) |
| Automação de leads falhando | Distribuição de leads simples e auditável (RF-72) |
| App/celular ruim | Painel responsivo com cadastro pelo celular (RF-44) |
| Extras escondidos | Preço público, sem taxa de implantação (D9) |
| Sistema lento, curva de aprendizado | Metas de performance (seção 15); fluxo de cadastro em ≤ 5 min |

---

## 5. Fases do produto

Cada fase tem objetivo, escopo, entrega esperada e o que não fazer. O detalhamento em milestones, épicos e issues está na seção 19 (só o MVP é detalhado em issues; V2 e Depois serão detalhados quando o MVP sair do beta).

### Fase 1 — MVP (meta: ~9 semanas com agentes em paralelo + 2 semanas de beta; D33)
- **Objetivo:** corretores e imobiliárias do ABC publicam a carteira numa vitrine 3D própria e recebem leads no WhatsApp; validação com 10 corretores em beta e início das vendas.
- **Escopo:**
  - Vitrine multi-tenant (`{slug}.imobiliary.com.br` + domínio próprio) com mapa 3D híbrido do ABC; outras cidades aceitas, com 3D por município em até 24 h (2D até lá).
  - Ficha com galeria, dados, entorno, sol, localização em 3 níveis, CRECI, link de tour/vídeo, WhatsApp, visita; selo "Vendido/Alugado" por 30 dias.
  - Página SSR por imóvel (SEO + prévia no WhatsApp).
  - Painel: cadastro de imóveis em 4 etapas, fotos (marca d'água opcional), ciclo de vida, leads, visitas, perfil, plano, PWA.
  - Avisos de lead por WhatsApp (WhatsMiau) + e-mail + push.
  - Imobiliária: equipe, assentos, distribuição de leads.
  - Importação VRSync/CSV, exportação VRSync, exportação completa da conta.
  - IA: texto do anúncio e fotos inteligentes (limites D27).
  - Cobrança Asaas, validação de CRECI, admin, LGPD, observabilidade, site de vendas.
- **Entrega esperada:** todos os RF marcados [MVP] implementados e rastreados (19.8); metas da §9.7 cumpridas em p75 real; revisões de performance, realismo, UX e segurança aprovadas (19.5); beta com NPS ≥ 40 e ≥ 8 de 10 corretores com ≥ 5 imóveis publicados.
- **Não fazer:** tudo o que está em V2, Depois e Fora do escopo; imersão no celular (D8); curvas de nível; modo escuro (D34); destaque pago; chat de terceiros (D31); qualquer item não rastreado a um RF/RNF/D sem ADR.

### Fase 2 — V2 (após o beta; ~8–10 semanas, a detalhar em issues)
- **Objetivo:** gerar demanda própria e atender lançamentos.
- **Escopo:** portal regional do ABC opt-in, sem destaque pago (D25); busca em linguagem natural (RF-77); buscas salvas e alertas; empreendimentos/lançamentos com DWV/Órulo (D23); comparador; planta; upload de vídeo próprio; decoração virtual paga com selo (RF-78); papel assistente; cartão para Instagram; páginas de bairro/cidade (SEO); estatísticas avançadas; feed Imovelweb; sincronização de agenda.
- **Entrega esperada:** portal com ≥ 50% das organizações participando e tráfego orgânico crescente; lançamentos importados de DWV/Órulo.
- **Não fazer:** destaque pago; ranking por pagamento; app nativo.

### Fase 3 — Depois
- **Objetivo:** aprofundar valor de dados e rede.
- **Escopo:** ruído/alagamento, sugestão de preço (AVM), rede de parceria entre corretores, app nativo (só se o PWA não bastar), temas por cliente.
- **Entrega esperada:** definida quando a fase começar.
- **Não fazer:** entrar em administração de locação (ver Fora do escopo).

### Fora do escopo (não-objetivos)
- Administração de locação (contratos, repasses, boletos de aluguel, vistorias): domínio de ERPs como Kenlo e Superlógica; integrar, não competir.
- Financiamento e correspondente bancário.
- Chatbot que conversa com o visitante no lugar do corretor.
- Conectar o WhatsApp pessoal do corretor à plataforma (D22).
- Idiomas além do português do Brasil.

---

## 6. Requisitos funcionais

### 6.1 Vitrine pública
- **RF-01** [MVP] Cada organização tem vitrine em `{slug}.imobiliary.com.br` e pode ligar domínio próprio (ex.: `marinatoledo.com.br`) com SSL automático. A vitrine só fica pública depois que o CRECI é aprovado (RF-90).
- **RF-02** [MVP] A vitrine abre no mapa 3D enquadrando a carteira do corretor, com a lista sincronizada ao lado (desktop) ou em gaveta (celular).
- **RF-03** [MVP] Cabeçalho com nome/logo, foto do corretor e **CRECI visível**; clique abre o perfil.
- **RF-04** [MVP] Lista de imóveis com foto de capa, finalidade, bairro, preço, área, quartos, vagas. Passar o mouse destaca o pin e vice-versa.
- **RF-05** [MVP] Estados: carregando (esqueleto), vazio ("Nenhum imóvel com esses filtros" + limpar), erro de rede (tentar de novo), foto indisponível.
- **RF-06** [MVP] Modo demonstração para prospects (dados de exemplo com selo "Exemplo").
- **RF-07** [MVP] Sem WebGL 2 disponível, a vitrine mostra a lista completa e as fichas (sem mapa) e avisa em uma linha que o mapa não é suportado no aparelho. (Mapa estático em imagem foi descartado: exigiria renderização de mapa no servidor.)
- **RF-08** [MVP] Página inicial de vendas do Imobiliary (`imobiliary.com.br`): proposta, vitrine de demonstração, preços públicos (D17), cadastro.

### 6.2 Página do imóvel e compartilhamento
- **RF-12** [MVP] Cada imóvel tem URL canônica SSR `/{slug-do-imovel}-{codigo}` com HTML completo, JSON-LD `RealEstateListing`/`Offer` e sitemap por organização.
- **RF-13** [MVP] Imagem de prévia (OG 1200×630) gerada no servidor com capa, preço, bairro e marca, para WhatsApp/Instagram/Facebook.
- **RF-14** [MVP] Abrir a URL do imóvel carrega a vitrine já com o imóvel selecionado e a câmera nele (deep link).
- **RF-15** [MVP] A ficha mostra CRECI do corretor responsável (F) e da imobiliária (J), com destaque ≥ 25% do tamanho do nome (manual CRECISP).
- **RF-16** [MVP] Botão "Compartilhar" (copiar link; Web Share no celular quando disponível).

### 6.3 Mapa e navegação (detalhes técnicos na seção 9)
- **RF-20** [MVP] Filtros: finalidade (venda/locação), tipo (apartamento, casa, sobrado, terreno, comercial), cidade, bairro, faixa de preço, quartos mínimos, vagas mínimas, área mínima. Filtros refletem no mapa (pins esmaecidos ou ocultos) e na lista, e ficam na URL.
- **RF-21** [MVP] Pins agrupados por proximidade com contagem; clique no grupo aproxima.
- **RF-22** [MVP] Clique no pin, no prédio destacado ou no card abre a ficha e leva a câmera ao imóvel.
- **RF-23** [MVP] Controles: norte, zoom, inclinar/2D, enquadrar carteira; nomes de ruas e pontos de interesse ligáveis.
- **RF-24** [MVP] Imóvel com localização exata e prédio associado aparece com o volume destacado (cor de ação) usando a altura informada pelo corretor; nos níveis rua/aproximada aparece uma área circular, sem prédio destacado.
- **RF-25** [MVP, desktop] Camada de beleza no foco: sombras do sol, oclusão de ambiente, árvores e marcos modelados, num raio de ~500 m da câmera.
- **RF-26** [MVP] Leitura de coordenada sob o cursor (desktop) e escala gráfica.

### 6.4 Ficha do imóvel
- **RF-30** [MVP] Galeria com miniaturas, tela cheia, setas e teclado; contador; legenda do cômodo (vinda da IA, editável).
- **RF-31** [MVP] Entorno: o ponto de interesse mais próximo de cada categoria, até 6 categorias (estação, escola, saúde, mercado, parque, shopping) com distância em linha reta (rótulo curto "linha reta") e tempo a pé estimado, calculados no servidor a partir da coordenada exata. Nos níveis rua/aproximada, as distâncias são arredondadas para múltiplos de 250 m e mostradas no máximo 3 categorias, para impedir que alguém triangule o ponto exato.
- **RF-32** [MVP] Dados: preço, condomínio, IPTU (anual e mensal), área útil/total, quartos/suítes, banheiros, vagas, andar e pavimentos, ano, aceita pet, mobiliado, características (lista padronizada), código.
- **RF-33** [MVP] Localização: nível exato → coordenadas e altitude aproximada; nível rua → nome da rua e bairro; nível aproximado → bairro e área no mapa. Botão "Ver localização exata" no nível aproximado/rua dispara o fluxo de contato (RF-53).
- **RF-34** [MVP] Ações: WhatsApp, pedir visita, compartilhar, girar em volta (desktop).
- **RF-35** [MVP] Sol: controle de data e hora (padrão agora), posição calculada com `suncalc`; botão "ver o dia inteiro".
- **RF-36** [MVP] Link de tour 3D/vídeo (Matterport, YouTube, Instagram) exibido incorporado quando o serviço permitir e como botão externo quando não permitir. [V2] Planta e upload de vídeo próprio.

### 6.5 Painel do corretor — imóveis
- **RF-40** [MVP] Cadastro em etapas: localização → dados → fotos → revisão → publicar. Salva rascunho automaticamente a cada etapa.
- **RF-41** [MVP] Localização: buscar por CEP (preenche rua/bairro/cidade) e/ou clicar no mapa; o pin encaixa no prédio clicado (Overture). Corretor escolhe o nível de exibição (padrão aproximado) e informa nº de pavimentos/andar.
- **RF-42** [MVP] Validação: título 10–100 caracteres, preço > 0, área > 0, endereço no Brasil, ≥ 5 fotos para exportar a portais (aviso, não bloqueio, para a vitrine). Imóvel em cidade sem 3D publica normalmente com mapa 2D e dispara a expansão (RF-94).
- **RF-43** [MVP] Fotos: upload múltiplo direto ao R2 (URL assinada), retomável, até 40 fotos, JPG/PNG/HEIC/WebP até 20 MB; reordenar arrastando; escolher capa; status por foto (enviando, processando, pronta, erro).
- **RF-44** [MVP] Cadastro completo pelo celular, incluindo fotos da câmera.
- **RF-45** [MVP] Status: rascunho, publicado, pausado, reservado, vendido/alugado. Vendido/alugado fica 30 dias com selo "Vendido"/"Alugado", sem preço e sem botões de contato, e depois sai da vitrine automaticamente (D21). Reservado: selo "Reservado", preço e contato mantidos. Anúncio sem atualização há 60 dias recebe alerta "confirme se ainda está disponível"; após 90 dias sem confirmação, é pausado (ataca o anúncio-isca).
- **RF-46** [MVP] Editar, duplicar, excluir (lixeira por 30 dias).
- **RF-47** [MVP] Importação: arquivo XML (VRSync) ou URL de feed (sincronização diária) e CSV com modelo; relatório de importação com erros por imóvel; imóveis importados entram como rascunho para revisão de localização.
- **RF-48** [MVP] Exportação: feed VRSync por organização (URL privada com token) para ZAP/VivaReal. Nível de localização → `displayAddress`: exata = All, rua = Street, aproximada = Neighborhood. O endereço completo é enviado (o portal pede para busca); latitude/longitude só são enviadas no nível exata. Vendidos/alugados e pausados saem do feed na hora.
- **RF-49** [MVP] Marca d'água opcional (logo da organização no canto, 20% de opacidade), aplicada só nas variantes públicas; a original fica intacta.

### 6.6 Leads e visitas
- **RF-50** [MVP] Clique em WhatsApp registra lead (imóvel, origem, UTM, horário) e abre `wa.me/55DDDNUMERO?text=` com mensagem pronta contendo título e link do imóvel.
- **RF-51** [MVP] Pedido de visita: nome, WhatsApp, dia preferido, período; validação; consentimento LGPD (finalidade clara + checkbox separado e não marcado para marketing).
- **RF-52** [MVP] Aviso de lead ao corretor em até 1 minuto: mensagem no WhatsApp do corretor enviada do número da plataforma via WhatsMiau (nome do interessado, imóvel, link para o painel), + e-mail + notificação do navegador (painel PWA). Se o envio pelo WhatsApp falhar ou a sessão cair, o e-mail e a notificação continuam e o admin é alertado. Resumo diário opcional.
- **RF-57** [MVP] O envio de WhatsApp passa por uma interface própria (`NotificationChannel`) com implementação WhatsMiau; trocar para a Cloud API oficial é uma nova implementação, sem mudar o resto do sistema. O número da plataforma envia só mensagens transacionais para corretores cadastrados que aceitaram receber (opt-in no cadastro), com limite de taxa.
- **RF-53** [MVP] "Ver localização exata": pede nome e WhatsApp, registra o lead com data/hora e então libera as coordenadas daquele imóvel para aquele visitante (token na sessão). O registro serve de prova de apresentação.
- **RF-54** [MVP] Painel de leads: lista com status (novo, em atendimento, visita marcada, perdido, fechado), notas, filtro por imóvel e origem; exportar CSV.
- **RF-55** [MVP] Agenda de visitas simples com confirmação por link.
- **RF-56** [MVP] Visitante pode pedir exclusão dos próprios dados (link no e-mail/política).

### 6.7 Perfil e marca
- **RF-60** [MVP] Perfil público: nome, foto, CRECI, bio curta (até 280 caracteres), bairros atendidos, contatos, redes.
- **RF-61** [MVP] Marca: logo, nome da vitrine. Cor de ação fixa do sistema (azul) no MVP; tema por cliente fica para depois.
- **RF-62** [MVP] Estatísticas básicas: visitas na vitrine, fichas abertas, leads por imóvel (últimos 30 dias).

### 6.8 Imobiliária
- **RF-70** [MVP] Admin convida corretores por e-mail; cada um ocupa um assento cobrado.
- **RF-71** [MVP] Imóvel pertence à organização e tem um corretor responsável (aparece na ficha).
- **RF-72** [MVP] Distribuição de leads: para o responsável do imóvel (padrão) ou rodízio entre corretores selecionados; registro de quem recebeu.
- **RF-73** [MVP] Admin vê todos os imóveis e leads; corretor vê os seus.
- **RF-74** [MVP] Ao remover um corretor, os imóveis dele passam a outro responsável escolhido pelo admin.

### 6.9 IA
- **RF-75** [MVP] "Gerar texto": título e descrição curta (≤ 600 caracteres) a partir dos dados estruturados, distâncias calculadas e legendas das fotos. O corretor sempre revisa antes de publicar. Proibido citar números que não estejam nos dados; proibido adjetivos de superlativo não verificáveis ("o melhor", "único").
- **RF-76** [MVP] "Fotos inteligentes": classifica o cômodo de cada foto, sugere ordem (fachada/sala primeiro) e capa, sinaliza foto escura, tremida, torta ou duplicada, e aponta se faltam fotos para o mínimo de 5.
- **RF-77** [V2] Busca em linguagem natural no portal (texto → filtros + proximidade).
- **RF-78** [V2] Decoração virtual (extra pago), com selo "imagem ilustrativa" gravado na foto e original sempre disponível.

### 6.10 Plano, cobrança e conta
- **RF-80** [MVP] Teste grátis de 14 dias sem cartão, contados a partir da aprovação do CRECI; depois plano mensal (Corretor R$ 149; Imobiliária R$ 109 por assento, mínimo 2).
- **RF-81** [MVP] Pagamento por Pix, boleto ou cartão recorrente (Asaas); NFS-e automática; extrato e segunda via no painel.
- **RF-82** [MVP] Cancelamento em 2 cliques, sem multa; exportação completa (imóveis em XML/CSV + fotos em ZIP + leads em CSV) disponível por 90 dias após cancelar.
- **RF-83** [MVP] Inadimplência: aviso em D+1, D+5; vitrine pausada em D+10 (dados preservados).

### 6.11 Admin da plataforma
- **RF-90** [MVP] Fila de validação de CRECI: dados informados, link direto para a busca pública de corretores do CRECI da UF, botões aprovar/recusar com motivo. Meta: até 1 dia útil. Lista de organizações, planos e status de pagamento.
- **RF-91** [MVP] Acesso de suporte à conta do cliente somente com consentimento e registro em log de auditoria.
- **RF-92** [MVP] Moderação: denúncia de anúncio pelo visitante ("anúncio indisponível", "informação errada", "suspeita de golpe").
- **RF-93** [MVP] Painel do pipeline do mapa (versão dos tiles publicada, data dos dados, municípios cobertos, fila de expansão).
- **RF-94** [MVP] Expansão do 3D: ao publicar o primeiro imóvel num município sem cobertura, o sistema enfileira o município (código IBGE). Um job gera os tiles daquele município (base, prédios, relevo, POIs) e publica em até 24 h; no máximo 10 municípios novos por dia (excedente fica na fila, com aviso ao corretor). O imóvel aparece em mapa 2D até lá.
- **RF-95** [MVP] Status da sessão do WhatsMiau no admin (conectado/desconectado) com alerta por e-mail ao admin quando cair.

---

## 7. Fluxos de usuário

### 7.1 Visitante (link recebido no WhatsApp)
1. Toca no link do imóvel → página carrega com prévia (SSR) e o mapa 3D já centralizado no imóvel.
2. Vê fotos, preço, dados, entorno e sol.
3. Se a localização é aproximada, toca "Ver localização exata" → informa nome e WhatsApp → vê o ponto exato.
4. Toca "WhatsApp" → conversa com o corretor com a mensagem pronta; ou pede visita.
5. Volta para a vitrine e explora outros imóveis do corretor.

### 7.2 Visitante (vitrine pela bio do Instagram)
1. Abre a vitrine → mapa enquadra a carteira, lista ao lado.
2. Filtra (ex.: locação, 2+ quartos, Santo André).
3. Clica em pin/card → ficha → mesmo fluxo de contato.

### 7.3 Corretor: primeiro acesso (onboarding ≤ 15 min de trabalho + até 1 dia útil de validação)
1. Cadastro: nome, e-mail, WhatsApp (com opt-in para receber avisos de lead), CRECI (F/J) e UF → verificação de e-mail.
2. Escolhe o endereço da vitrine (subdomínio).
3. Enquanto o CRECI é validado, já pode importar carteira (XML/URL/CSV) ou cadastrar imóveis; tudo fica em rascunho e a vitrine mostra "em validação" só para ele.
4. Revisa a localização dos importados no mapa (fila "precisa de localização").
5. CRECI aprovado → recebe WhatsApp e e-mail; publica → recebe o link pronto para WhatsApp.
6. Teste de 14 dias começa na aprovação; no D10 é convidado a escolher pagamento. CRECI recusado → e-mail com o motivo e como corrigir.

### 7.4 Corretor: cadastrar imóvel (≤ 5 min)
1. "Novo imóvel" → busca CEP ou clica no mapa → pin encaixa no prédio → escolhe nível de localização e pavimentos.
2. Preenche dados (finalidade, tipo, preço, área, cômodos, características).
3. Envia fotos (do celular ou computador) → IA ordena, escolhe capa e aponta problemas.
4. "Gerar texto" → revisa título e descrição.
5. Revisão com prévia da ficha → publicar → link copiado.

### 7.5 Corretor: atender lead
1. Recebe no WhatsApp, vindo do número do Imobiliary: "Novo interessado em Apartamento Centro: Ana, (11) 9…. Abrir: link". Também recebe e-mail e notificação do navegador.
2. Abre o painel → vê origem e histórico → muda status → registra nota.
3. Marca visita → visitante recebe link de confirmação.

### 7.6 Imobiliária
1. Admin cria conta (CRECI-J) → convida corretores → define regra de leads.
2. Corretores cadastram imóveis como responsáveis.
3. Admin acompanha leads por corretor e imóvel.

### 7.7 Cancelamento
1. Plano → Cancelar → motivo (opcional) → confirmação na própria tela.
2. Vitrine fica no ar até o fim do período pago; exportação disponível por 90 dias.

---

## 8. Telas

| # | Tela | Desktop | Celular | Fase |
|---|---|---|---|---|
| T0 | Site de vendas do Imobiliary (proposta, demonstração, preços, cadastro) | Página longa | Página longa | MVP |
| T1 | Vitrine (mapa + lista) | Lista à esquerda, controles à direita | Mapa + gaveta inferior com cards em carrossel | MVP |
| T2 | Ficha do imóvel | Painel à direita (460 px) | Gaveta ocupando 60% inferior | MVP |
| T3 | Galeria em tela cheia | Setas + teclado | Deslizar | MVP |
| T4 | Perfil do corretor | Modal | Tela cheia | MVP |
| T5 | Contato/visita/localização exata | Dentro da ficha | Dentro da gaveta | MVP |
| T6 | Página SSR do imóvel (sem JS: HTML completo) | — | — | MVP |
| T7 | Login, cadastro, recuperar senha, verificar e-mail | Centralizado | Tela cheia | MVP |
| T8 | Onboarding (subdomínio, importar, primeiro imóvel) | Passo a passo | Passo a passo | MVP |
| T9 | Painel — início (resumo, leads novos, imóveis a revisar) | | | MVP |
| T10 | Painel — imóveis (lista, filtros, status, ações em lote) | Tabela | Lista | MVP |
| T11 | Painel — cadastro/edição de imóvel (4 etapas) | Mapa à esquerda, formulário à direita | Etapas em tela cheia | MVP |
| T12 | Painel — importação e relatório | | | MVP |
| T13 | Painel — leads (lista, detalhe, notas) | | | MVP |
| T14 | Painel — visitas (agenda) | | | MVP |
| T15 | Painel — perfil e marca | | | MVP |
| T16 | Painel — equipe (imobiliária) | | | MVP |
| T17 | Painel — plano, pagamento, extrato, cancelar, exportar | | | MVP |
| T18 | Painel — domínio próprio (instruções DNS + status) | | | MVP |
| T19 | Admin da plataforma (fila de CRECI, organizações, cobertura do mapa, sessão do WhatsApp, denúncias) | | | MVP |
| T20 | Política de privacidade, termos, página de exclusão de dados | | | MVP |
| T21 | Portal regional do ABC | | | V2 |

Estados obrigatórios em cada tela: carregando, vazio, erro, sem permissão, conteúdo longo (nomes e endereços longos), offline (celular).
Visual: guia Samara adaptado (DESIGN.md): fundo #fefefe, cards brancos, painéis flutuantes com sombra simples, títulos grandes e leves (Plus Jakarta Sans 300), azul #0096f7 só para ação, raio 12 px, sem subtítulos nem textos longos.

### 8.1 Princípios de experiência e usabilidade (checklist da revisão de UX, E20-07)
1. **O mapa nunca bloqueia.** Lista, cabeçalho e ficha aparecem antes do mapa terminar de carregar; o mapa entra por cima sem empurrar o conteúdo (CLS ≈ 0).
2. **Contato em até 3 toques** a partir de qualquer imóvel aberto (abrir ficha → WhatsApp).
3. **Resposta imediata:** todo toque tem retorno visual em ≤ 100 ms (estado pressionado, destaque, esqueleto).
4. **Uma ação principal por tela**, em azul; o resto é secundário ou fantasma.
5. **Texto mínimo:** títulos grandes, sem subtítulos, sem parágrafos explicativos; rótulos curtos e concretos ("Ver localização exata", "Pedir visita").
6. **Celular primeiro na mão:** ações principais na metade de baixo da tela (zona do polegar); gaveta com 3 alturas; nada importante escondido atrás de gesto sem alternativa visível.
7. **Lista sincronizada com o mapa** em hover, seleção e filtros; a lista é o caminho acessível completo (RNF-40).
8. **Nada se perde:** rascunho automático; desfazer em ações destrutivas (lixeira); confirmações na própria tela, nunca em pop-up do navegador.
9. **Estados sempre desenhados:** carregando, vazio, erro com "Tentar de novo", sem permissão, offline (componentes do E03-04).
10. **Movimento com propósito:** voos de câmera curtos e suaves; sem animação decorativa; `prefers-reduced-motion` respeitado.
11. **Confiança visível:** CRECI destacado, corretor identificado, "linha reta" nas distâncias, selo em imagem ilustrativa, data de atualização do anúncio.
12. **Tempos-alvo testados com pessoas reais:** cadastrar imóvel ≤ 5 min; achar imóvel por filtro e chamar no WhatsApp ≤ 60 s; onboarding ≤ 15 min de trabalho.

---

## 9. Mapa: arquitetura, visual e performance

### 9.1 Área e dados
- Área inicial: 7 municípios (Santo André, São Bernardo do Campo, São Caetano do Sul, Diadema, Mauá, Ribeirão Pires, Rio Grande da Serra), ~830 km², recorte pelos limites IBGE com margem de 2 km.
- Expansão (D19, RF-94): qualquer município do Brasil entra como um "pacote" próprio de tiles quando recebe o primeiro imóvel. O cliente carrega os pacotes dos municípios presentes na carteira; o estilo do mapa referencia uma fonte por pacote.
- Cobertura atual do OSM (contagem de `way["building"]` em 02/12/2026): Santo André 12.403; Mauá 4.676; São Caetano 2.751; Ribeirão Pires 2.376; Rio Grande da Serra 613; Diadema 528; São Bernardo sem resposta da consulta. Por isso os contornos vêm do Overture (D2), o que torna a contagem do OSM irrelevante para o produto.

### 9.2 Pipeline de dados (fora do app)
Roda em GitHub Actions (runner com Java e Python) e publica no R2. Dois gatilhos:
- **Mensal:** atualiza todos os municípios cobertos.
- **Expansão:** um Worker consome a fila de municípios novos (RF-94) e dispara o workflow via API do GitHub (`workflow_dispatch`) com o código IBGE; no máximo 10 por dia.

Passos por município (pacote = `{codigo_ibge}`):
1. **Base OSM:** extrato Brasil da Geofabrik (~2,0 GB, cacheado no runner por mês) → `osmium extract` com o polígono IBGE do município + 2 km.
2. **Prédios:** consultar Overture Maps Buildings (Parquet público) com DuckDB, recortado ao polígono. Altura = `height` do OSM/Overture → senão `building:levels` × 3,1 m → senão padrão por classe (casa 6 m, residencial 18 m, comercial 8 m, industrial 10 m, garagem 3 m).
3. **Relevo:** ANADEM v1 (30 m, modelo de terreno sem viés de vegetação, CC BY 4.0 segundo o OpenTopography; D26), Copernicus GLO-30 como reserva → `gdalwarp` para EPSG:3857 → codificação Terrarium (WebP) z8–z14 → `{ibge}-dem.pmtiles`.
4. **Tiles vetoriais:** Planetiler com perfil próprio → `{ibge}-base.pmtiles` (ruas com nome e classe, água, áreas verdes, ferrovia, rótulos) e `{ibge}-predios.pmtiles` (contorno + `render_height` + `id`).
5. **Pontos de interesse:** do OSM (estações, escolas, saúde, mercados, parques, shoppings) → tabela `poi` no Postgres (para distâncias) + camada de rótulos nos tiles.
6. **Árvores:** pontos `natural=tree` do OSM + amostragem em áreas verdes → `{ibge}-arvores.pmtiles` (pontos), usados só pela camada three.js.
7. **Publicação versionada:** arquivos com versão no nome (`3547809-predios.2026-12.pmtiles`), manifesto `coverage.json` com municípios e versões, troca atômica; versão anterior fica 30 dias. Ao concluir, atualiza a tabela `municipality_coverage` e avisa os corretores com imóveis em 2D naquele município.
8. **Atribuição na tela:** © OpenStreetMap contributors (ODbL), Overture Maps, Copernicus/ANADEM, conforme licenças.

Tamanho estimado: dezenas a poucas centenas de MB no total (estimativa; medir no primeiro build).

### 9.3 Camadas no cliente
| Camada | Tecnologia | Fonte | Zoom | Desktop | Celular |
|---|---|---|---|---|---|
| Relevo | MapLibre `raster-dem` + `terrain` | `{ibge}-dem.pmtiles` | 8–14 | exagero 1,4 | exagero 1,2 |
| Base (quadras, água, verde) | MapLibre `fill` | `{ibge}-base` | 8+ | ✓ | ✓ |
| Ruas | MapLibre `line` (casing + preenchimento) | `{ibge}-base` | 10+ | ✓ | ✓ |
| Prédios | MapLibre `fill-extrusion` (cor quase branca, gradiente vertical, cantos arredondados) | `{ibge}-predios` | 14+ (15+ no celular) | ✓ | ✓ |
| Rótulos de rua e POI | MapLibre `symbol` | `{ibge}-base` | 14+ | ✓ | ✓ (menos) |
| Imóveis (pins e grupos) | MapLibre `symbol` com fonte GeoJSON agrupada | API | todos | ✓ | ✓ |
| Imóvel selecionado | Marcador HTML + destaque do volume | API | — | ✓ | ✓ |
| Camada de beleza no foco | three.js em `CustomLayerInterface` | prédios do viewport + árvores + GLB | 15+ | ✓ | ✗ |

### 9.4 Camada de beleza (three.js, só desktop)
- Ativa quando zoom ≥ 15 e a câmera está parada ou lenta; desativa ao afastar (economia).
- Reconstrói em um Web Worker as malhas dos prédios do viewport (raio ~500 m) a partir das features já carregadas pelo MapLibre (`querySourceFeatures`). Para não duplicar, os prédios dentro do raio recebem `feature-state { foco: true }` e a `fill-extrusion` usa `fill-extrusion-height` = 0 para eles (expressão com `feature-state`); fora do foco, nada muda. Validar na prova técnica da semana 1; plano B: desligar a `fill-extrusion` inteira em zoom ≥ 16 e renderizar só pela camada three.js.
- Luz direcional com sombras (posição do sol via `suncalc`, data/hora da ficha), luz hemisférica suave, oclusão de ambiente (SSAO/N8AO, desligável por qualidade), névoa leve.
- Árvores instanciadas (`InstancedMesh`, copa + tronco) a partir de `{ibge}-arvores`.
- Marcos modelados no Blender (D30), exportados em glTF com compressão Meshopt e texturas KTX2, carregados sob demanda por proximidade. Lista do MVP (2 por cidade):
  - Santo André: Paço Municipal; Estação Prefeito Celso Daniel–Santo André.
  - São Bernardo do Campo: Paço Municipal; Igreja Matriz da Boa Viagem.
  - São Caetano do Sul: Estação São Caetano do Sul; Espaço Verde Chico Mendes (portal/edificação principal).
  - Diadema: Paço Municipal; Estação/Terminal Diadema.
  - Mauá: Paço Municipal; Estação Mauá.
  - Ribeirão Pires: Estação Ribeirão Pires; Complexo Ayrton Senna (Represa Billings).
  - Rio Grande da Serra: Estação Rio Grande da Serra; Igreja Matriz de Rio Grande da Serra.
  - Substituição de qualquer item é livre se faltar referência fotográfica; o número (14) é o compromisso.
- Imóvel selecionado com volume destacado (azul claro + contorno azul), pulso suave.
- Perfis (E05-08): `alto` = imersão completa; `medio` = imersão reduzida (sombra 1024, sem oclusão, sem fachadas, árvores sem sombra); `leve` = sem imersão (celular e desktops fracos); `2d` = sem relevo.
- Qualidade adaptativa: mede o tempo de quadro; se a média passa de 22 ms por 2 s, reduz em ordem: oclusão → resolução de sombra → fachadas → sombra das árvores → árvores → desativa a camada (cai para `leve`).
- Risco: sincronização de câmera e relevo depende dos ganchos de camada customizada do MapLibre (relevo nesses ganchos é experimental, v6.13+). Mitigação: prova técnica na semana 1 (seção 19).

### 9.5 Pins e imóveis
- A vitrine carrega um GeoJSON da carteira da organização (centenas de pontos, poucos KB, cache no edge).
- Coordenada publicada por nível: exata (ponto real), rua (ponto deslocado para o meio do trecho de rua mais próximo, sem número), aproximada (ponto com deslocamento determinístico aleatório de 150–400 m, mesmo valor sempre para o mesmo imóvel, + círculo de 400 m). A coordenada real nunca vai no GeoJSON público.
- Agrupamento com `cluster: true` (supercluster interno), raio 50 px, até zoom 16.
- Portal V2 (milhares de imóveis): tiles vetoriais dinâmicos gerados por Worker com `ST_AsMVT` no Postgres via Hyperdrive, com cache no edge e invalidação por organização.

### 9.6 Celular (D8)
- Mesmo estilo, sem camada three.js, sem árvores e sombras; `maxPitch` 60°, `pixelRatio` máximo 2, prédios a partir do zoom 15, rótulos reduzidos.
- Gestos: um dedo move, dois giram/inclinam; botão "2D" visível.
- Se o dispositivo reporta pouca memória (`navigator.deviceMemory` ≤ 2) ou o primeiro quadro demora > 1,5 s, abre em 2D (sem relevo) com opção "ativar 3D".

### 9.7 Orçamento de performance (RNF)
| Métrica | Desktop (notebook intermediário, gráfico integrado) | Celular (Android intermediário, 4G) |
|---|---|---|
| Mapa interativo (p75) | ≤ 3 s | ≤ 4,5 s |
| Página do imóvel LCP (p75) | ≤ 2 s | ≤ 2,5 s |
| Quadros por segundo navegando | ≥ 50 (meta 60) | ≥ 30 |
| JS inicial da vitrine (gzip, sem mapa) | ≤ 120 KB | ≤ 120 KB |
| Biblioteca do mapa | carregada após o HTML; three.js só sob demanda no desktop | sem three.js |
| Dados antes da primeira interação | ≤ 1,5 MB | ≤ 1 MB |
| Tile vetorial médio | ≤ 150 KB | idem |
| Memória da aba | ≤ 600 MB | ≤ 300 MB |
| INP (p75) | ≤ 200 ms | ≤ 200 ms |
| CLS (p75) | ≤ 0,1 | ≤ 0,1 |
| Imersão visível após parar no foco | ≤ 1,5 s | — |
| Pacote three.js + imersão (gzip) | ≤ 180 KB, carregado sob demanda | não carregado |
| Tile de relevo médio | ≤ 60 KB | idem |
| JS inicial do painel (gzip) | ≤ 250 KB | ≤ 250 KB |

Medição contínua: Web Vitals reais (RUM) via PostHog; teste de carga do mapa em aparelho físico de referência a cada release.

### 9.8 Especificação de realismo e imersão (checklist da revisão de realismo, E20-06)
Meta: "maquete arquitetônica ao sol" — crível, calma e precisa; nunca "jogo/cartoon" (DESIGN.md).

| Aspecto | Especificação | Onde |
|---|---|---|
| Luz | Sol real por data/hora (`suncalc`), luz hemisférica suave, tom quente perto do nascer/pôr do sol, névoa leve coerente com o céu do MapLibre | E05-09, E06-03 |
| Sombras | Projetadas por prédios, marcos e árvores no foco; resolução 2048 (alto)/1024 (médio); sem serrilhado visível a 300 m | E06-03 |
| Oclusão de ambiente | Em tela (N8AO ou equivalente) no perfil alto; contato visível entre prédio e chão | E06-03 |
| Prédios | Altura real quando existir (D2); cor quase branca com variação sutil por prédio; telhado cerâmico suave em casas, laje com platibanda em prédios; cantos arredondados nas extrusões | E04-02, E05-03, E06-02 |
| Fachadas | Janelas procedurais por pavimento (3,1 m), térreo diferente em comércio; sem textura fotográfica | E06-04 |
| Vegetação | Árvores reais do OSM + amostragem em áreas verdes e calçadas; 3 portes; cor Evergreen variada; LOD sem "pipoco" | E04-05, E06-05 |
| Relevo | ANADEM com exagero 1,4 (desktop) / 1,2 (celular); câmera nunca atravessa o terreno; sem bordas de "bloco" | E04-03, E05-05 |
| Ruas e rótulos | Ruas com contorno e hierarquia por classe; nomes acompanhando a via; contraste ≥ 4,5:1 | E05-03 |
| Água | Represas e rios em azul claro; sem reflexos dinâmicos no MVP | E05-03 |
| Marcos | 14 marcos reconhecíveis (D30), estilo maquete, ≤ 30 mil triângulos e ≤ 1 MB cada | E06-06, E06-07 |
| Câmera | Voos com curva suave e duração proporcional; inclinação 55–60° ao abrir imóvel; "girar em volta"; limites na cobertura | E05-05 |
| Transições | Fade-in de prédios/árvores; troca extrusão ↔ malha three.js sem descontinuidade; sem flashes | E06-09 |
| Escala humana | Proporções reais (pavimento 3,1 m; casas 6 m; árvores 6–14 m) | E04-02, E06-05 |
| Validação | 5 moradores/corretores do ABC reconhecem 3 de 4 locais sem rótulos; gravação de navegação aprovada | E20-06 |

### 9.9 Regras de implementação para performance (checklist da revisão de performance, E20-05)
1. **Main thread livre:** nenhuma tarefa > 50 ms durante navegação; geometria (prédios do foco, árvores) sempre em Web Worker; nenhuma tarefa de geometria > 8 ms no main thread.
2. **Renderização sob demanda:** câmera parada = nenhum quadro novo; `triggerRepaint` só com animação ativa; pausar tudo em aba oculta.
3. **Carregamento em camadas:** HTML e lista → estilo e base → relevo → prédios → imóveis → imersão (só desktop, zoom ≥ 15, `import()` dinâmico do three.js).
4. **Orçamentos de bundle:** JS inicial da vitrine ≤ 120 KB gzip sem o mapa; MapLibre carregado após o HTML; three.js nunca no celular; divisão de código por rota (vitrine, painel, admin, site).
5. **Tiles:** médio ≤ 150 KB, máximo ≤ 500 KB; versão no nome + `cache-control: immutable`; brotli/gzip; nenhum tile passa pelo banco.
6. **GPU:** ≤ 300 draw calls por quadro; camada de imersão ≤ 1,5 milhão de triângulos no perfil alto; instancing para repetição; texturas KTX2; geometria Meshopt; descarte (`dispose`) ao sair do foco.
7. **Qualidade adaptativa:** perfis alto/médio/leve/2D (E05-08) e degradação por tempo de quadro (E06-08).
8. **Imagens:** AVIF/WebP com `srcset` (320/800/1600); `loading="lazy"` exceto a capa da ficha (pré-carregada); dimensões declaradas (sem CLS).
9. **Dados:** carteira da vitrine e fichas em cache de edge com invalidação por organização; consultas da vitrine p95 ≤ 50 ms sem cache; nenhuma consulta no caminho de navegação do mapa.
10. **SSR:** TTFB ≤ 200 ms com cache de edge; páginas públicas sem chamadas bloqueantes a serviços externos.
11. **Memória:** aba ≤ 600 MB (desktop) / ≤ 300 MB (celular); montar/desmontar o mapa 20× sem crescimento.
12. **Medição obrigatória:** Lighthouse CI com orçamentos no PR; laboratório de aparelhos (E20-04) a cada milestone; métricas reais p75 (E20-03).

---

## 10. Arquitetura de software

### 10.1 Stack
| Camada | Escolha | Observação |
|---|---|---|
| App (vitrine SSR + painel) | TanStack Start (React, TanStack Router, server functions) | Deploy com Wrangler; SSR nas páginas públicas |
| Estado/dados no cliente | TanStack Query | Cache e revalidação |
| UI | Componentes próprios no estilo Samara + Radix UI (acessibilidade) | Tokens no CSS (`:root`) |
| Mapa | maplibre-gl v6, pmtiles, three, suncalc, @turf/turf | Licenças abertas |
| Formulários/validação | React Hook Form + Zod (validação compartilhada cliente/servidor) | |
| ORM/migrações | Drizzle ORM + drizzle-kit | SQL portátil |
| Banco | Neon Postgres 17 + PostGIS + pg_trgm + unaccent (+ pgvector na V2) em `aws-sa-east-1` | Branch por ambiente/PR |
| Conexão ao banco | Cloudflare Hyperdrive | Só pool de conexões; **cache de consultas desligado** (§11.3) |
| Autenticação | Better Auth (e-mail+senha, link mágico, Google) com organizações | Sessões no Postgres |
| Arquivos | Cloudflare R2 (fotos, PMTiles, exportações) | Sem custo de banda |
| Imagens | Cloudflare Images (transformações sobre o R2) | Variantes: 320, 800, 1600 px, WebP/AVIF |
| Filas e tarefas | Cloudflare Queues + Cron Triggers | IA, importações, feeds, e-mails |
| Domínios de clientes | Cloudflare for SaaS (custom hostnames) | 100 incluídos, depois US$ 0,10/hostname |
| E-mail | Resend | Transacional |
| Pagamentos | Asaas (assinaturas, Pix, boleto, cartão, NFS-e, webhooks) | |
| IA | API Anthropic (modelos Claude: Haiku para volume, Sonnet para casos difíceis) | Custo controlado pelo teto D27; preços conferidos na tarefa P4 |
| Observabilidade | Sentry (erros), PostHog (produto + Web Vitals; sem cookies nas vitrines, D28), Workers Logs | |
| Avisos por WhatsApp | WhatsMiau (API hospedada, compatível em parte com Evolution API) atrás da interface `NotificationChannel` | Não oficial; plano B Cloud API (D22) |
| Notificações do navegador | Web Push (painel PWA com service worker) | Reserva do WhatsApp |
| Pipeline do mapa | GitHub Actions: osmium, DuckDB, Planetiler, GDAL | Mensal |
| Modelagem 3D | Blender (via MCP quando útil) → glTF + gltfpack (Meshopt) + KTX2 | Marcos e kit de peças |

### 10.2 Diagrama
```mermaid
flowchart LR
  V[Visitante] -->|HTTPS| CF[Cloudflare edge]
  C[Corretor] -->|HTTPS| CF
  CF --> W[Worker TanStack Start<br/>SSR + API + server functions]
  CF --> T[Worker de tiles<br/>PMTiles range]
  T --> R2[(R2: PMTiles, fotos,<br/>exportações, GLB)]
  W --> H[Hyperdrive] --> DB[(Neon Postgres + PostGIS<br/>São Paulo)]
  W --> R2
  W --> IMG[Cloudflare Images]
  W --> Q[Queues]
  Q --> WK[Workers consumidores<br/>IA, importação, feed, e-mail]
  WK --> AI[API Anthropic]
  WK --> RS[Resend]
  WK --> WM[WhatsMiau<br/>número da plataforma]
  WK --> GHA
  WK --> DB
  W <--> AS[Asaas<br/>webhooks]
  GHA[GitHub Actions<br/>pipeline mensal + expansão] --> R2
```

### 10.3 Multi-tenancy
- Resolução da organização pelo `Host` em middleware: subdomínio (`*.imobiliary.com.br`, rota wildcard no Worker) ou domínio próprio (tabela `domain` → organização; certificado pelo Cloudflare for SaaS).
- Toda consulta roda com `app.org_id` definido na sessão do Postgres; RLS bloqueia acesso cruzado mesmo com bug na aplicação.
- Páginas públicas cacheadas no edge com chave por host; invalidação por organização ao publicar/editar (`purge by tag`).

### 10.4 Estrutura do repositório (monorepo)
```
apps/web            TanStack Start (vitrine, painel, admin)
apps/tiles          Worker de PMTiles
apps/jobs           Workers consumidores de filas
packages/db         Drizzle schema, migrações, políticas RLS
packages/map        Estilo MapLibre, camada three.js, utilitários geo
packages/ui         Componentes e tokens (Samara)
packages/shared     Zod schemas, tipos, formatação pt-BR
pipeline/           Scripts do mapa (osmium, DuckDB, Planetiler, GDAL)
assets/3d           Fontes .blend e GLB exportados
docs/               PRD, DESIGN, épicos, decisões (ADR), revisões, runbook
tests/              Ponta a ponta (Playwright) e teste visual do mapa
```

Dono de cada pasta dentro de `apps/web` (evita conflito entre agentes; ver 19.6):

| Pasta | Épico dono |
|---|---|
| `src/routes/(site)` | E19 (páginas legais: E18) |
| `src/routes/(vitrine)`, `src/features/vitrine` | E07 (página do imóvel e OG: E08) |
| `src/routes/(painel)/{entrar,cadastro,onboarding,perfil}`, layout e navegação do painel, início (T9) | E09 (números do início: E10-08) |
| `src/routes/(painel)/imoveis`, `src/features/listing-wizard` | E10 (botões de IA: E14) |
| `src/routes/(painel)/{leads,visitas}` | E11 |
| `src/routes/(painel)/equipe` | E12 |
| `src/routes/(painel)/importar` | E13 |
| `src/routes/(painel)/plano` | E15 |
| `src/routes/(painel)/dominio` | E17 |
| `src/routes/(admin)` | E16 |
| `src/routes/api/v1/*`, `src/server/<domínio>` | épico do domínio correspondente |
| raiz do app, `src/router.tsx`, middleware (inclui bloqueio de vitrine por estado da conta, E07-11 fornece as telas) | E01 |
| `apps/jobs` (configuração, bindings de filas e cron) | E01; cada consumidor em `apps/jobs/src/<domínio>` é do épico do domínio |

### 10.5 Contratos (congelados no M0 pelo E02-06)
Todos os tipos vivem em `packages/shared/src/contracts`. Mudança depois do M0 exige ADR (19.6).

**10.5.1 HTTP públicos (`/api/v1`)**
| Método e rota | Entrada | Saída | Épico |
|---|---|---|---|
| `GET /vitrine/listings.geojson` (host = organização) | filtros opcionais | FeatureCollection de `ListingPublic` (sem coordenada exata) | E07 |
| `GET /listings/{id}` | — | `ListingPublic` completo para a ficha | E07 |
| `GET /listings/{id}/nearby` | — | `Nearby[]` já arredondado pelo nível | E07 |
| `POST /leads/whatsapp` | `{ listingId, utm, turnstileToken }` | `{ redirectUrl }` | E11 |
| `POST /visits` | `{ listingId, nome, telefone, dia, periodo, consentimentos, turnstileToken }` | `{ visitId }` | E11 |
| `POST /unlock/{listingId}` | `{ nome, telefone, consentimentos, turnstileToken }` | `{ lat, lon, token }` | E11 |
| `POST /reports` | `{ listingId, motivo, detalhe, turnstileToken }` | `{ ok }` | E11 |
| `POST /privacy/requests` | `{ contato, tipo }` | `{ ok }` (envia código) | E18 |
| `POST /privacy/verify` | `{ contato, codigo }` | `{ requestId }` | E18 |
| `POST /visits/{token}/confirm` | — (link sem login para o visitante) | `{ status }` | E11 |
| `GET /listings/available/{tokenAssinado}` | — (link de um clique no e-mail/WhatsApp ao corretor) | página de confirmação | E10 |
| `POST /events` | `{ tipo, listingId?, host }` (sem identificador do visitante) | `204` | E07 |
| `GET /feeds/vrsync/{token}.xml` | — | XML VRSync | E13 |
| `GET /og/{listingId}.png` | — | imagem 1200×630 | E08 |
| `GET /sitemap.xml`, `GET /robots.txt` (por host) | — | — | E08 |
| `GET tiles.imobiliary.com.br/{arquivo}/{z}/{x}/{y}` e `/coverage.json` | — | tiles e manifesto | E01, E04 |

**10.5.2 Server functions do painel e do admin** (autenticadas; `org_id` da sessão)
- `listings.*`: `list`, `get`, `createDraft`, `updateStep`, `publish`, `setStatus`, `duplicate`, `trash`, `restore`, `confirmAvailable` (E10)
- `photos.*`: `createUploadUrl`, `completeUpload`, `reorder`, `setCover`, `remove` (E10)
- `ai.*`: `generateText`, `analyzePhotos`, `usage` (E14)
- `leads.*`, `visits.*`: `list`, `get`, `setStatus`, `addNote`, `exportCsv`, `confirm` (E11)
- `team.*`: `invite`, `accept`, `remove`, `setRoutingRule` (E12)
- `imports.*`, `exports.*`: `uploadFile`, `setFeedUrl`, `report`, `requestFullExport` (E13)
- `billing.*`: `summary`, `subscribe`, `changeMethod`, `switchAnnual`, `cancel` (E15)
- `domains.*`: `add`, `status`, `remove` (E17)
- `profile.*`, `org.*`: `get`, `update`, `checkSlug`, `grantSupportAccess`, `revokeSupportAccess` (E09; consumido pelo E16-03)
- `geo.*`: `cep`, `nearestStreet`, `buildingAt` (E10; usa `cep_cache` e `street_segment`)
- `notifications.*`: `subscribePush`, `unsubscribePush`, `preferences` (E11)
- `exports.feedToken`, `exports.rotateFeedToken` (E13)
- `admin.*`: `creciQueue`, `creciDecide`, `orgs`, `enterSupport` (só com `support_grant` válido), `reports`, `coverage`, `reprocessCoverage`, `whatsappStatus`, `aiCosts`, `setBeta` (E16)

**10.5.3 Webhooks**
- `POST /api/webhooks/asaas` (token do Asaas; idempotente por id de evento) — E15
- `POST /api/webhooks/whatsmiau` (segredo em header; eventos `connection.update`, `messages.update`) — E11
- `POST /api/webhooks/pipeline` (assinado com segredo do GitHub Actions; informa município publicado ou com erro → emite `coverage.published`) — E04

**10.5.4 API do pacote de mapa (`@imobiliary/map`)**
- `<MapView mode="vitrine|picker|admin" listings filters selectedId sunTime quality onSelect onHover onCamera onUnsupported />`
- Métodos: `flyToListing(id)`, `fitPortfolio()`, `orbit()`, `setSunTime(date)`, `setQuality(perfil)`.
- Extensão para a imersão (E05 expõe, E06 usa): `registerImmersion(layer)`, `setFocusBuildings(ids, oculto)` (aplica `feature-state` na extrusão sem o E06 editar o estilo), `getSunDirection()`, `onQualityChange`.
- `picker`: `onPick({ lat, lon, buildingId?, buildingClass?, nearestStreet })`.

**10.5.5 Filas e eventos** (Cloudflare Queues; mensagens tipadas)
| Evento/fila | Produz | Consome |
|---|---|---|
| `photo.process` → `photo.ready` | E10 | E10, E14 |
| `listing.changed` / `listing.published` | E10, E13 | E07-09 (purge), E07-04 (entorno), E04-09 (verifica cobertura e, se faltar, enfileira `coverage.expand` — único gatilho de expansão), E13-05 (feed) |
| `ai.text`, `ai.photos` | E14 | E14 |
| `notify.send` | E09 (aprovação CRECI, boas-vindas), E10 (alertas 60/90 dias), E04 (3D pronto), E11 (lead, visita, denúncia), E12 (convite), E13 (importação/exportação pronta), E15 (teste, cobrança), E16 (moderação), E17 (domínio ativo), E18 (pedidos do titular) | E11-04 |
| `coverage.expand` → `coverage.published` | E04-09 | E04-09 (avisa via `notify.send`), E07-09 (purge das vitrines afetadas) |
| `poi.updated` | E04-05 | E07-04 |
| `import.run` | E13 | E13 |
| `retention.run`, `listing.lifecycle` (cron) | cron | E18-04, E10-06 |

---

## 11. Banco de dados

### 11.1 Tabelas principais
| Tabela | Campos-chave | Notas |
|---|---|---|
| `organization` | id, tipo (autonomo/imobiliaria), nome, nome_vitrine, slug, creci_numero, creci_uf, creci_tipo (F/J), creci_validado_em, logo, marca_dagua (bool), regra_leads (responsavel/rodizio), corretor_ve_carteira (bool), beta (bool), plano_id, status_conta (em_validacao/teste/ativa/inadimplente/cancelada/suspensa) | Raiz do tenant; mapeada como `organization` do plugin do Better Auth (campos adicionais) |
| `user` | id, nome, email, telefone, creci (F), avatar, bio (≤ 280), bairros_atendidos (text[]), redes (jsonb), aviso_whatsapp_optin | Better Auth (tabela `user` com campos adicionais) |
| `session`, `account`, `verification`, `two_factor` | conforme Better Auth | Gerenciadas pelo Better Auth |
| `invitation` | id, org_id, email, papel, token, expira_em, status | Plugin de organizações do Better Auth (E12-01) |
| `membership` | org_id, user_id, papel (owner/admin/corretor/assistente), ativo, rodizio (bool) | Mapeada como `member` do plugin do Better Auth; assento cobrado = corretor ativo |
| `domain` | org_id, host, tipo (subdominio/proprio), status_ssl, verificado_em | |
| `listing` | id, org_id, responsavel_id, codigo, slug, status, finalidade, tipo, titulo, descricao, preco, condominio, iptu_anual, area_util, area_total, quartos, suites, banheiros, vagas, andar, pavimentos, ano, aceita_pet, mobiliado, caracteristicas (text[]), tour_url, cep, rua, numero, complemento, bairro, cidade, codigo_ibge, **geom (Point 4326, exata)**, nivel_localizacao (exata/rua/aproximada), **geom_publica (Point 4326)**, building_ref (id Overture), origem_import (fonte + id externo), publicado_em, confirmado_em, alerta_disponibilidade_em, vendido_em, excluido_em, criado_em, atualizado_em | `geom` nunca exposta sem permissão |
| `listing_photo` | id, listing_id, r2_key, ordem, capa, largura, altura, phash, comodo_ia, comodo_editado, qualidade_flags (jsonb), status | |
| `listing_nearby` | listing_id, categoria, poi_id, distancia_m, versao_poi | Entorno calculado (E07-04); recalculado em `listing.published` e `poi.updated` |
| `poi` | id, categoria, nome, geom, fonte, versao | Do pipeline (E04-05) |
| `street_segment` | id, nome, classe, geom (LineString 4326), codigo_ibge, versao | Do pipeline (E04-05); usado no nível "rua" (E02-04) e na rua mais próxima (E05-10, E10-02) |
| `neighborhood` | id, nome, cidade, codigo_ibge, geom (MultiPolygon ou Point quando só houver ponto) | Do pipeline (E04-05), a partir de lugares do OSM |
| `lead` | id, org_id, listing_id, nome, telefone, email, origem (whatsapp/visita/localizacao), utm (jsonb), consentimento_marketing, consentimento_texto_versao, ip_hash, status, atribuido_a, criado_em | Dados pessoais |
| `lead_event` | lead_id, tipo, autor_id, nota, criado_em | Histórico |
| `visit` | id, lead_id, listing_id, data, periodo, status, token_confirmacao | |
| `location_unlock` | listing_id, lead_id, sessao_hash, liberado_em | Prova de apresentação |
| `import_job` / `import_item` | origem (xml/url/csv), status, erros (jsonb) | |
| `feed_export` | org_id, formato (vrsync), token, ultima_geracao | |
| `ai_job` | tipo (texto/fotos), listing_id, modelo, tokens, custo_estimado, status, resultado (jsonb) | Controle de custo |
| `subscription` / `invoice` | asaas_id, plano, assentos, status, valor, vencimento | Espelho do Asaas |
| `audit_log` | org_id, ator_id, acao, alvo, dados (jsonb), ip_hash, criado_em | Suporte e LGPD |
| `report` | listing_id, motivo, detalhe, status | Moderação |
| `municipality_coverage` | codigo_ibge, nome, uf, status (fila/gerando/publicado/erro), versao, publicado_em | Expansão do 3D (RF-94) |
| `notification` | org_id, user_id, canal (whatsapp/email/push), tipo, status, tentativas, erro, enviado_em | Avisos e reservas (RF-52) |
| `push_subscription` | user_id, endpoint, chaves, criado_em | Web Push |
| `creci_review` | org_id, revisor_id, decisao, motivo, criado_em | Validação (RF-90) |
| `consent` | id, titular_tipo (lead/usuario/org), titular_id, finalidade (contato/marketing/aviso_whatsapp/termos/dpa), texto_versao, concedido_em, revogado_em, ip_hash | E18-01, E18-03 |
| `privacy_request` | id, contato_hash, tipo (acesso/correcao/exclusao/portabilidade), org_id, status, prazo_em, resolvido_em | E18-02 |
| `support_grant` | org_id, concedido_por, expira_em, revogado_em | E16-03 |
| `cep_cache`, `geocode_cache` | chave, resultado (jsonb), fonte, criado_em | E10-02, E13-04 |
| `export_job` | org_id, tipo (completa/feed), status, r2_key, expira_em | E13-06 |
| `usage_daily` | org_id, listing_id, dia, evento, total | Agregados sem identificar visitante (E07-10 → E10-08) |
| `feature_flag` | chave, org_id (opcional), valor | Liberação gradual (ex.: importação antes do E13) |

### 11.2 Índices e consultas
- GiST em `listing.geom`, `listing.geom_publica`, `poi.geom`, `neighborhood.geom`.
- Entorno: `ORDER BY poi.geom <-> listing.geom LIMIT 1` por categoria (KNN), gravado em `listing_nearby` ao publicar e recalculado quando a versão do `poi` muda.
- Busca textual: `tsvector` em português com `unaccent` + `pg_trgm` para bairro/rua.
- Filtros: índice composto `(org_id, status, finalidade, tipo, preco)`.

### 11.3 Segurança no banco
- RLS em todas as tabelas com `org_id`; papel da aplicação sem `BYPASSRLS`; `app.org_id` definido com `SET LOCAL` dentro de transação explícita em toda requisição.
- **Cache de consultas do Hyperdrive desligado** para a conexão da aplicação (o cache usa o texto da consulta como chave e poderia devolver resultado de outra organização); teste automático no E02-02 e no E20-08.
- `geom` e campos de endereço exato só em views/funções que checam nível de localização ou desbloqueio.
- Backups: dump diário (`pg_dump`) no R2 com retenção de 30 dias é a garantia oficial de RPO (RNF-11); a restauração instantânea do Neon é um bônus, não um requisito.

---

## 12. Infraestrutura, ambientes e custos

### 12.1 Ambientes
- `dev` (local com Wrangler + branch Neon), `preview` (por pull request: Worker de preview + branch Neon), `prod`.
- Segredos no Cloudflare (Wrangler secrets); nada de segredo no repositório.
- CI: GitHub Actions — lint, tipos, testes, migrações em branch Neon, deploy de preview; produção por merge na `main`.

### 12.2 Estimativa de custo mensal no ano 1 (300 organizações, 15 mil imóveis, 150 mil fotos, até 300 mil sessões/mês)
| Item | Estimativa (US$/mês) | Observação |
|---|---|---|
| Workers Paid (inclui 10M req) | 5–20 | US$ 0,30 por milhão adicional |
| R2 (fotos ~45 GB + tiles) | 1–10 | Sem custo de banda |
| Cloudflare Images | 0–20 | ~5 mil transformações únicas grátis, depois US$ 0,50/mil (estimativa de ~37 mil/mês) |
| Cloudflare for SaaS | 0–20 | 100 domínios incluídos, depois US$ 0,10 cada |
| Neon Launch (SP) | 15–40 | US$ 0,106/hora de processamento, US$ 0,35/GB-mês, sem mínimo; ~US$ 15 em banco pequeno |
| WhatsMiau | preço não publicado | Exemplos na documentação citam R$ 30–200/mês por faixa de instâncias (ilustração, não tabela oficial); usamos 1 instância |
| GitHub Actions (pipeline) | 0–10 | Minutos incluídos no plano; expansão limitada a 10 municípios/dia |
| Resend | 0–20 | |
| IA (texto + fotos) | 10–50 | Limitado pelo teto de US$ 3/organização/mês (D27) |
| Sentry/PostHog | 0–50 | Planos gratuitos no início |
| **Total** | **~US$ 35–260 + WhatsMiau** | |

Preços consultados em 02/12/2026 nas páginas oficiais; revisar antes de contratar.

---

## 13. Integrações

| Integração | Uso | Fase | Observações |
|---|---|---|---|
| WhatsApp (`wa.me`) | Contato do visitante | MVP | Sem custo; registrar lead antes de redirecionar |
| WhatsMiau | Avisar o corretor de lead novo, CRECI aprovado, visita marcada | MVP | Não oficial (sessão tipo WhatsApp Web, QR Code); só número da plataforma; webhooks sem assinatura HMAC → validar por segredo em header; monitorar `connection.update` |
| WhatsApp Cloud API | Plano B do WhatsMiau | Pronto para ativar | Cobrança por mensagem por categoria (utility ~US$ 0,007 no Brasil segundo pesquisa; conferir o rate card no dia da ativação) |
| GitHub API | Disparar a expansão do 3D (`workflow_dispatch`) | MVP | Token com escopo mínimo |
| Busca pública de corretores do CRECI | Validação manual no admin | MVP | Sem API conhecida; link direto |
| BrasilAPI (principal) / ViaCEP (reserva) | CEP → endereço | MVP | Volume baixo (só no cadastro); cache de CEP no banco; falha das duas → preenchimento manual |
| Geocodificação | Endereço → coordenada para imóveis importados sem lat/long | MVP | Nominatim (máx. 1 req/s, cache obrigatório) para importação em lote lenta; Google Geocoding (US$ 5/mil, 10 mil grátis/mês) como alternativa; o corretor sempre confirma o pin |
| Grupo OLX (ZAP/VivaReal) | Exportar feed VRSync | MVP | Especificação em developers.grupozap.com; validar com o canal de parceiros |
| Imovelweb | Exportar feed (OpenNavent) | V2 | Especificação a obter com o portal no início da V2 |
| Importação de CRMs | XML VRSync / CSV | MVP | CRMs integram com portais via XML; variações testadas com arquivos reais (tarefa P3) |
| Asaas | Assinaturas e NFS-e | MVP | Webhooks idempotentes |
| Resend | E-mails transacionais | MVP | Domínio com SPF/DKIM/DMARC |
| Instagram | Cartão do imóvel (imagem 1080×1350 gerada) | V2 | Sem API de publicação no MVP |
| Matterport/YouTube/Instagram | Tour e vídeo por link (RF-36) | MVP | Incorporado quando o serviço permitir; senão botão externo |

---

## 14. IA

| Recurso | Entrada | Saída | Modelo | Guardrails | Fase |
|---|---|---|---|---|---|
| Texto do anúncio | Dados estruturados, distâncias calculadas, legendas das fotos, tom escolhido | Título (≤ 100) e descrição (≤ 600) | Claude Haiku (volume) | Só fatos dos dados; sem números inventados; sem superlativos; checagem automática de números citados vs. dados; corretor revisa | MVP |
| Fotos inteligentes | Fotos (variante 800 px) | Cômodo, ordem sugerida, capa, flags de qualidade, duplicatas | Claude Haiku com visão | Nunca altera a foto; só sugere | MVP |
| Busca em linguagem natural | Frase do visitante | Filtros + ponto de referência | Claude Haiku + pgvector | Mostra os filtros entendidos e permite corrigir | V2 |
| Decoração virtual | Foto de cômodo vazio | Foto mobiliada | Fornecedor especializado (a escolher) | Selo "imagem ilustrativa" gravado; original sempre visível (CDC) | V2 |

Regras gerais:
- Nenhum dado pessoal de lead vai para APIs de IA.
- Processamento assíncrono em fila, com limite por organização/dia e registro de custo em `ai_job`.
- Prompts versionados no repositório; avaliação com um conjunto fixo de 50 imóveis antes de trocar modelo ou prompt.

---

## 15. Requisitos não funcionais

### Performance e escala
- **RNF-01** Orçamentos da seção 9.7 são critério de aceite de release.
- **RNF-02** Tiles e fotos servidos 100% do edge (R2 + cache); o banco não participa da navegação do mapa.
- **RNF-03** Carteira da vitrine (GeoJSON) e páginas de imóvel cacheadas no edge, invalidadas por organização.
- **RNF-04** A arquitetura deve suportar 10× a meta do ano 1 (3 mil organizações, 150 mil imóveis, 3 milhões de sessões/mês) sem mudança de stack, apenas de plano.
- **RNF-05** Uploads e processamentos pesados sempre assíncronos (filas).

### Disponibilidade e dados
- **RNF-10** Disponibilidade mensal da vitrine ≥ 99,9%.
- **RNF-11** RPO ≤ 24 h (dump diário próprio no R2, E02-07; a restauração do Neon é bônus); RTO ≤ 4 h.
- **RNF-12** Migrações reversíveis e testadas em branch.

### Segurança e privacidade
- **RNF-20** Coordenada exata e número do imóvel nunca aparecem em respostas públicas, HTML, GeoJSON ou tiles quando o nível não é "exata" ou não houve desbloqueio.
- **RNF-21** RLS por organização; testes automatizados de isolamento entre tenants.
- **RNF-22** Proteção contra robôs nos formulários (Cloudflare Turnstile) e limite de taxa por IP em leads e desbloqueios.
- **RNF-23** Senhas com hash forte (Better Auth); 2FA obrigatório para admins da plataforma e opcional para clientes; sessões com expiração.
- **RNF-24** Uploads validados por tipo real (magic bytes), metadados EXIF de localização removidos das fotos públicas.
- **RNF-25** Log de auditoria para acesso de suporte, exportações e exclusões.

### LGPD
- **RNF-30** Corretor/imobiliária = controlador dos dados de leads; plataforma = operador. Contrato de operador (DPA) no aceite dos termos; lista pública de suboperadores (Cloudflare, Neon, Resend, Asaas, Anthropic, Sentry, PostHog, WhatsMiau); os DPAs de cada um são reunidos na tarefa P2.
- **RNF-31** Consentimento registrado com data, versão do texto e finalidade; marketing com opt-in separado.
- **RNF-32** Direitos do titular: acesso, correção, exclusão e portabilidade via página própria e via painel do corretor.
- **RNF-33** Retenção: leads apagados 24 meses após o último contato (configurável pelo controlador); logs técnicos 90 dias.
- **RNF-34** Dados hospedados em São Paulo sempre que o fornecedor permitir (Neon `aws-sa-east-1`); transferências internacionais cobertas por cláusulas-padrão (Res. CD/ANPD nº 19/2024).

### Acessibilidade e SEO
- **RNF-40** WCAG 2.2 AA nas telas do painel e na lista/ficha; a lista é o caminho completo por teclado e leitor de tela para tudo o que o mapa oferece.
- **RNF-41** Contraste mínimo 4,5:1 em textos; foco visível; `prefers-reduced-motion` desliga voos de câmera e pulsos.
- **RNF-42** Página de imóvel indexável sem JavaScript; sitemap e `robots.txt` por organização; `canonical` correto em domínio próprio.

### Observabilidade e qualidade
- **RNF-50** Erros no Sentry com contexto de organização (sem dados pessoais); alertas para taxa de erro e latência.
- **RNF-51** Testes: unitários (regras de negócio), integração (API + banco em branch), ponta a ponta (fluxos 7.1, 7.3, 7.4) com Playwright, e teste visual do mapa (capturas de referência).
- **RNF-52** Teste de performance do mapa em aparelho físico de referência a cada release.

### Suporte
- **RNF-60** Botão "Ajuda" no painel com base de ajuda em português e WhatsApp de suporte humano; primeira resposta em até 1 dia útil (D24, D31).

### Compatibilidade
- **RNF-70** Navegadores: Chrome, Edge, Firefox e Safari nas duas últimas versões; Android 10+ e iOS 16+. WebGL 2 obrigatório para o mapa (sem ele, RF-07).
- **RNF-71** Idioma: português do Brasil; moeda BRL; datas no fuso America/Sao_Paulo.

### Análise de uso
- **RNF-72** Vitrines públicas sem cookies de análise (D28); eventos agregados por organização; nenhuma ferramenta de rastreamento de terceiros (pixels de anúncio) no MVP.

---

## 16. Conformidade legal

| Tema | Regra | Como o produto atende |
|---|---|---|
| CRECI em anúncios | Lei 6.530/78; Res. COFECI 1.065/2007; manual CRECISP (destaque ≥ 25% do nome) | RF-03, RF-15; bloqueio de publicação sem CRECI validado |
| Publicidade enganosa | CDC arts. 37 e 38 | Distâncias calculadas com rótulo "linha reta" (RF-31); IA sem números inventados (RF-75); selo em imagem alterada (RF-78); anúncios antigos pausados (RF-45) |
| Dados pessoais | LGPD | RNF-30 a RNF-34 |
| Dados abertos | ODbL (OSM), licenças Overture, Copernicus/ANADEM | Atribuição visível no mapa; dados derivados publicados conforme ODbL quando aplicável (avaliar com jurídico) |
| Fotos | Direito autoral | Termos: o corretor declara ter direito sobre as fotos enviadas |
| Nota fiscal | NFS-e municipal | Emissão via Asaas |
| Termos do WhatsApp | Integrações não oficiais podem levar ao bloqueio do número | Só número da plataforma, só mensagens transacionais com opt-in, baixo volume; plano B Cloud API (D22, RF-57) |
| Decoração virtual (V2) | CDC; referência: Califórnia AB 723 | Selo gravado + original disponível (RF-78) |

---

## 17. Planos e preços (decididos — D17)

| Plano | Para | Preço | Inclui |
|---|---|---|---|
| Corretor | Autônomo, 1 assento | **R$ 149/mês** | Vitrine 3D, imóveis ilimitados, qualquer cidade (D19), domínio próprio, leads com aviso no WhatsApp, importação/exportação, IA (100 textos/mês + fotos, D27) |
| Imobiliária | 2+ assentos | **R$ 109 por assento/mês (mínimo 2)** | Tudo do Corretor + equipe, distribuição de leads, painel do admin; limites de IA por assento |
| Plano anual | Qualquer | 2 meses grátis (pagamento à vista ou em 12× no cartão) | Mesmo conteúdo |
| Extras [V2] | Qualquer plano | por uso, preço publicado antes do lançamento do recurso | Decoração virtual (por foto), upload de vídeo próprio |

Princípios (D9): sem fidelidade, sem taxa de implantação, preço público, cancelamento no painel. Reajuste anual pelo IPCA, avisado com 30 dias.
Referência de mercado: Tecimob R$ 129,90/mês (+ R$ 19,90 por corretor), Imobzi a partir de R$ 129, ImobiBrasil a partir de R$ 54,99, Loft com plano gratuito para autônomo.

---

## 18. Riscos e mitigação

| Risco | Prob. | Impacto | Mitigação |
|---|---|---|---|
| Sincronizar three.js com câmera/relevo do MapLibre é instável | Média | Alto | Prova técnica na semana 1; plano B: camada de beleza sem relevo (área plana local) ou só MapLibre com `fill-extrusion` |
| Celular de entrada abaixo de 30 fps | Média | Alto | Modo 2D automático (9.6); teste em aparelho físico |
| Overture com prédios desatualizados ou faltando em bairros novos | Média | Médio | Pipeline mensal; corretor pode marcar imóvel sem prédio (área de lote) |
| Corretor não aceita mostrar localização | Baixa (com D3) | Alto | Padrão aproximado + desbloqueio com registro |
| Importação de XML de CRMs com variações | Alta | Médio | Parser tolerante, relatório de erros, mapeamento por fornecedor |
| Concorrente grátis (Loft) | Média | Médio | Diferencial visual e de entorno; vender para quem quer marca própria |
| Mudança de preço de fornecedores (IA, Images, Neon) | Média | Baixo | Custos monitorados por `ai_job`; código portátil (Postgres puro, Drizzle) |
| Licença do ANADEM/Topodata não formalizada | Média | Baixo | Usar Copernicus GLO-30 (licença clara, atribuição) se ANADEM não confirmar |
| TanStack Start com ecossistema menor | Baixa | Médio | Padrões simples (middleware por Host, satori para OG); contribuição/issue upstream |
| Validação de CRECI sem API | Certa | Médio | Fila no admin com prazo de 1 dia útil (D24); rever processo acima de 30 cadastros/semana |
| Número do WhatsMiau bloqueado pelo WhatsApp | Média | Médio | Avisos também por e-mail e push; alerta ao admin; troca para Cloud API sem mudar o sistema (RF-57); nunca usar o número do corretor |
| Expansão de municípios gera custo e fila longa | Baixa | Médio | Limite de 10 municípios/dia; métrica de custo por município; prioridade por número de imóveis na fila |
| Gargalo humano do fundador (CRECI + suporte) | Média | Médio | Base de ajuda, respostas prontas, contratar apoio ao passar de 150 contas |

---

## 19. Plano de execução (Parte 2)

Hierarquia: **Fase** (seção 5) → **Milestone** (M0–M6, abaixo) → **Épico** (E01–E20, arquivos em `docs/epicos/`) → **Issue** (Exx-yy, dentro de cada épico). Fase, milestone, épico e issue têm sempre **objetivo, escopo, entrega esperada e não fazer**.

Premissas de prazo (D33): 4 a 6 agentes de código em paralelo, 1 pessoa revisando PRs e operando as tarefas P1–P7, aparelhos de referência disponíveis desde a semana 1. MVP completo em **~9 semanas**, seguido de **2 semanas de beta** (S10–S11) e abertura de vendas na S12. Referência sem paralelismo: ~15 semanas + beta.

### 19.1 Milestones

**M0 — Fundação e contratos (S1)**
- **Objetivo:** destravar o paralelismo e eliminar o maior risco técnico.
- **Escopo:** E01-01..03, E01-05/06; E02-01..06; E03-01/02; E04-00 a E04-03; E05-01 (prova técnica); E20-04; E20-05 (revisão do M0). Na S1 os agentes das trilhas B e C ajudam a trilha E (E03-01/02, E02-03, E02-06). E01-04, E02-07 e o ABC v0 (E04-04..07) fecham na S2 sem bloquear o gate.
- **Entrega esperada:** repositório com preview por PR; esquema, RLS e contratos congelados com stubs; seed de demonstração; Santo André no R2 (build manual); relatório da prova técnica com decisão (híbrido ou plano B).
- **Não fazer:** telas de produto; estilo final do mapa; integrações externas.
- **Gate:** E05-01 aprovado (≥ 50 fps desktop, ≥ 30 fps celular, camada three.js sem tremor no relevo) + E20-05 (M0).

**M1 — Vitrine com mapa (S2–S4)**
- **Objetivo:** a experiência pública completa com dados do seed.
- **Escopo:** E03-03 a E03-05; E04-04 a E04-08 (ABC final + base Brasil); E05-02 a E05-10; E07 (todas); E01-04; E02-07; E18-05 (regras de CRECI e distância); E20-02, E20-03.
- **Entrega esperada:** fluxos 7.1 e 7.2 até a ficha (contato por stub); metas da §9.7 sem a imersão; capturas de referência do mapa.
- **Não fazer:** imersão three.js (M5); SEO e OG (M3); leads reais (M3).
- **Gate:** E20-05 (performance), E20-06 (realismo do estilo base), E20-07 (UX da vitrine).

**M2 — Painel e dados reais (S2–S5)**
- **Objetivo:** o corretor cria conta e cadastra imóveis reais.
- **Escopo:** E09 (todas), E10 (todas), E14 (todas), E16-01. Importação aparece no onboarding só quando o E13 estiver pronto (`feature_flag`); até lá, cadastro manual.
- **Entrega esperada:** fluxos 7.3 e 7.4; IA de texto e fotos no wizard; aprovação de CRECI pelo admin.
- **Não fazer:** cobrança (M4); importação (M4); equipe (M4).
- **Gate:** E20-05, E20-07 (cadastro ≤ 5 min com 5 corretores).

**M3 — Conversão e compartilhamento (S4–S6)**
- **Objetivo:** link compartilhável e lead que chega em até 1 minuto.
- **Escopo:** E08 (todas), E11 (todas), E18-01, E18-05 (regra de texto da IA), E20-01 (fluxos disponíveis), E20-08.
- **Entrega esperada:** fluxos 7.1 e 7.5 completos; prévia no WhatsApp; aviso por WhatsMiau com reservas; desbloqueio de localização auditável.
- **Não fazer:** chatbot; Cloud API ativa; conectar WhatsApp do corretor.
- **Gate:** E20-05, E20-07, E20-08 (nenhum vazamento de coordenada exata).

**M4 — Negócio e escala (S5–S7)**
- **Objetivo:** cobrar, operar e crescer para além do ABC.
- **Escopo:** E12, E13, E15, E16-02 a E16-06, E17, E04-09, E04-10, E01-07, E20-10.
- **Entrega esperada:** fluxos 7.6 e 7.7; importação de 200 imóveis; feed VRSync válido; ciclo de cobrança em sandbox; domínio próprio ligado; município fora do ABC publicado em < 24 h; teste de carga 10×.
- **Não fazer:** cupons, destaque pago, extras pagos (V2).
- **Gate:** E20-05 (incluindo E20-10), E20-07, E20-08.

**M5 — Imersão e polimento (S5–S8; marcos começam na S2)**
- **Objetivo:** a "beleza única" com fluidez.
- **Escopo:** E06 (todas; E06-06 e E06-07 começam na S2/S3 porque só dependem do repositório); ajustes de performance apontados pelas revisões anteriores.
- **Entrega esperada:** foco com sombras, oclusão, fachadas, árvores e 14 marcos a ≥ 50 fps no notebook de referência; degradação automática funcionando.
- **Não fazer:** imersão no celular; reflexos de água; elementos animados (pessoas, carros).
- **Gate:** E20-06 (teste de reconhecimento: 3 de 4 locais), E20-05.

**M6 — Prontidão para o beta (S8–S9) e beta (S10–S11)**
- **Objetivo:** produto vendável e conforme a lei.
- **Escopo:** E18-02 a E18-04, E19, E20-01 (completa), E20-09; correções finais.
- **Entrega esperada:** todos os RF [MVP] rastreados (19.8) e aceitos; revisões finais aprovadas; beta concluído com os critérios do E20-09.
- **Não fazer:** features novas fora do PRD; cobrança durante o beta.
- **Gate:** todas as revisões (E20-05 a E20-08) sem item crítico; critérios do beta.

### 19.2 Épicos
| Épico | Arquivo | Milestone | Trilha | Issues |
|---|---|---|---|---|
| E01 Fundação, deploy e observabilidade | [E01](epicos/E01-fundacao.md) | M0 (E01-07: M4) | E | 7 |
| E02 Banco e contratos | [E02](epicos/E02-dados-e-contratos.md) | M0 | E | 7 |
| E03 Design system | [E03](epicos/E03-design-system.md) | M0–M1 | E | 5 |
| E04 Pipeline do mapa | [E04](epicos/E04-pipeline-mapa.md) | M0, M1, M4 | A | 11 |
| E05 Motor do mapa | [E05](epicos/E05-motor-do-mapa.md) | M0–M1 | A | 10 |
| E06 Imersão e marcos | [E06](epicos/E06-imersao.md) | M5 (marcos desde S2) | A | 10 |
| E07 Vitrine pública | [E07](epicos/E07-vitrine.md) | M1 | B | 11 |
| E08 SEO e compartilhamento | [E08](epicos/E08-seo-compartilhamento.md) | M3 | B | 4 |
| E09 Autenticação e onboarding | [E09](epicos/E09-auth-onboarding.md) | M2 | C | 6 |
| E10 Painel: imóveis e fotos | [E10](epicos/E10-painel-imoveis.md) | M2 | C | 8 |
| E11 Leads, visitas e notificações | [E11](epicos/E11-leads-notificacoes.md) | M3 | D | 7 |
| E12 Imobiliária | [E12](epicos/E12-imobiliaria.md) | M4 | D | 3 |
| E13 Importação e exportação | [E13](epicos/E13-importacao-exportacao.md) | M4 | E | 6 |
| E14 IA | [E14](epicos/E14-ia.md) | M2 | C (E14-01 pela trilha E na S4) | 4 |
| E15 Cobrança | [E15](epicos/E15-cobranca.md) | M4 | D | 5 |
| E16 Admin e operação | [E16](epicos/E16-admin-operacao.md) | M2 (E16-01), M4 | E (E16-02..06 executados pela trilha B na S6) | 6 |
| E17 Domínios próprios | [E17](epicos/E17-dominios.md) | M4 | D | 2 |
| E18 LGPD e conformidade | [E18](epicos/E18-lgpd-conformidade.md) | M1 (E18-05), M3, M6 | E | 5 |
| E19 Site de vendas | [E19](epicos/E19-site-de-vendas.md) | M6 | B | 1 |
| E20 Qualidade, revisões e beta | [E20](epicos/E20-qualidade-e-revisoes.md) | todos | E | 10 |

### 19.3 Trilhas paralelas e caminho crítico
| Trilha | Épicos | Agentes sugeridos |
|---|---|---|
| A — Mapa | E04, E05, E06 | 2 (pipeline + motor; imersão a partir da S5; marcos em paralelo desde a S2) |
| B — Vitrine | E07, E08, E19 | 1 |
| C — Painel | E09, E10, E14 | 1–2 |
| D — Conversão e negócio | E11, E12, E15, E17 | 1 |
| E — Plataforma e qualidade | E01, E02, E03, E13, E16, E18, E20 | 1 (+ a pessoa revisora) |

**Caminho crítico:** E01-01 → E01-02 → E02-01 → E02-06 (stubs) → E05-02 → E05-04 → E07-02/E07-03 → E08-01 → E11-01/E11-04 (depende de P5 na S4) → E20-01 → M6 → beta (depende de P2 e P6).
**Paralelismo liberado pelos stubs do E02-06:** vitrine (B) e painel (C) começam na S2 sem esperar implementações reais umas das outras.
**Riscos de prazo:** gate do M0 reprovado (plano B no §18 acrescenta ~1 semana); revisão de PR humana (limitar PRs a ≤ 400 linhas úteis); tarefas P1–P7 fora do prazo.

### 19.4 Cronograma
| Semana | Trilha A (Mapa) | Trilha B (Vitrine) | Trilha C (Painel) | Trilha D (Negócio) | Trilha E (Plataforma) |
|---|---|---|---|---|---|
| S1 | E04-00 (Santo André manual), E04-01..03, E05-01 (gate) | E03-01/02 (apoio à trilha E) | E02-03, E02-06 (apoio à trilha E) | — | E01-01..03, E01-05/06, E02-01/02/04/05, E20-04, E20-05 (M0) |
| S2 | E04-04..07 (ABC v0→final), E05-02..04, E06-06 | E07-01/02, E03-03..05 | E09-01..03, E09-06 | — | E01-04, E02-07, E16-01, E18-05 (regras de CRECI/distância) |
| S3 | E05-05..10, E04-08, E06-07 (início, segue até S7) | E07-03..06 | E09-04/05, E10-01, E10-03 | — | E20-02/03 |
| S4 | conferência final dos dados do ABC (E04-07), gate M1 | E07-07..11, gate M1 | E10-02, E10-04..07 | E11-01..03 | E18-01, E14-01 |
| S5 | E06-01..03, E06-10 | E08-01..04 | E10-08, E14-02..04, gate M2 | E11-04..07 | E20-01, E20-08 |
| S6 | E06-04..05, E04-09 | E16-02..06 | ajustes M2 | E12, E15-01/02, gate M3 | E13-01..03 |
| S7 | E06-08/09, E04-10 | E17-02 (apoio) | ajustes | E15-03..05, E17-01 | E13-04..06, E01-07, E20-10, gate M4 |
| S8 | gate M5 | E19-01 | correções | correções | E18-02..04 |
| S9 | correções | correções | correções | correções | E20-01 completa, revisões finais (gate M6) |
| S10–S11 | Beta (E20-09) | | | | |

### 19.5 Revisões obrigatórias (gates)
| Revisão | Issue | Checklist | Quando | Bloqueia |
|---|---|---|---|---|
| Performance | E20-05 (+ E20-10 no M4) | §9.7 e §9.9 | fim de todo milestone | milestone com meta estourada sem plano |
| Realismo e imersão | E20-06 | §9.8 | M1 (estilo) e M5 (imersão) | aspecto da §9.8 reprovado |
| UX e acessibilidade | E20-07 | §8.1 + RNF-40/41 | M1, M2, M3, M4, M6 | tarefa-alvo fora do tempo ou violação de acessibilidade |
| Segurança e privacidade | E20-08 | RNF-20 a RNF-25 | M3, M4, M6 | qualquer vazamento ou falha de isolamento |
| Conformidade legal | E18-05 (automática) | §16 | todo PR | CRECI ausente, distância sem "linha reta", número inventado |

Cada revisão gera `docs/revisoes/M{n}-{tipo}.md` com: o que foi medido, resultado contra a meta, itens críticos (bloqueiam) e melhorias (viram issues no épico dono).

### 19.6 Convenções para agentes de código
1. **Uma issue = uma branch = um PR.** Branch `exx-yy-descricao-curta`; título do PR `[Exx-yy] descrição`; corpo com a "Entrega esperada" da issue marcada item a item, URL de preview, RF/RNF cobertos e capturas ou vídeo quando houver tela.
2. **Só mexer na área de código do seu épico** (tabela da §10.4 e cabeçalho do épico). Precisou mexer em pasta de outro épico: PR separado, marcado `cross-epico`, revisado pelo dono daquela área.
3. **Contratos são lei:** `packages/db` e `packages/shared/src/contracts` pertencem ao E02. Mudança depois do M0 = ADR em `docs/adr/NNNN-titulo.md` (contexto, decisão, impacto nas trilhas) aprovado antes do código. Módulos de implementação compartilhada em `packages/shared/src/{notify,vrsync,ai,consent}` pertencem aos épicos E11, E13, E14 e E18, respectivamente, e só importam tipos de `contracts`.
4. **Decisões da seção 0 não mudam no código.** Discordou ou achou brecha: abrir ADR e parar a parte afetada.
5. **Desenvolva contra o seed e os stubs** (E02-05, E02-06); testes nunca chamam serviços externos reais (usar sandbox/mocks: Asaas sandbox, WhatsMiau falso, IA gravada).
6. **Textos da interface em português do Brasil**, curtos, sem subtítulos (§8.1); centralizados por feature para revisão.
7. **Performance é requisito:** PR que toca vitrine, mapa ou painel roda Lighthouse CI; PR que toca `packages/map` anexa medição no laboratório quando muda renderização.
8. **Segurança:** nunca logar dados pessoais; nunca expor `geom` exata; nunca segredos no repositório; toda server function checa sessão e organização.
9. **PRs pequenos:** ≤ 400 linhas úteis; issue grande vira sub-issues `Exx-yy.a`, `.b`.
10. **Commits** em português, no imperativo, sem linhas de atribuição.

### 19.7 Definição de pronto (vale para toda issue)
- [ ] "Entrega esperada" cumprida e demonstrada no preview do PR.
- [ ] Nada do "Não fazer" foi feito.
- [ ] Testes unitários/integração do que mudou; ponta a ponta quando tocar um fluxo da seção 7.
- [ ] Lint, tipos e checagens legais (E18-05) verdes; axe sem violações nas telas alteradas.
- [ ] Orçamentos de performance verdes (Lighthouse CI) nas rotas alteradas.
- [ ] Sem dados pessoais em logs; RLS e checagem de organização nas novas consultas.
- [ ] Documentação do pacote/runbook atualizada quando mudar operação.
- [ ] Revisado e aprovado pelo dono da área.

### 19.8 Rastreabilidade (requisito → issues)
| RF | Issues | RF | Issues |
|---|---|---|---|
| RF-01 | E01-06, E07-11, E09-03, E17-01 | RF-43 | E10-04 |
| RF-02 | E05-02, E07-01 | RF-44 | E10-04 |
| RF-03 | E07-01 | RF-45 | E10-06, E07-03 |
| RF-04 | E07-02 | RF-46 | E10-01, E10-06 |
| RF-05 | E03-04, E07-02 | RF-47 | E13-01, E13-02, E13-03, E13-04 |
| RF-06 | E02-05, E07-07 | RF-48 | E13-05 |
| RF-07 | E05-02, E07-08 | RF-49 | E10-05 |
| RF-08 | E19-01 | RF-50 | E11-01 |
| RF-12 | E08-01, E08-03 | RF-51 | E11-02 |
| RF-13 | E08-02 | RF-52 | E11-04, E09-05 |
| RF-14 | E08-04, E05-05 | RF-53 | E11-03 |
| RF-15 | E07-01, E07-03 | RF-54 | E11-05 |
| RF-16 | E08-04 | RF-55 | E11-06 |
| RF-20 | E07-02 | RF-56 | E18-02 |
| RF-21 | E05-04 | RF-57 | E11-04 |
| RF-22 | E05-04, E05-05 | RF-60 | E09-04, E07-07 |
| RF-23 | E05-07 | RF-61 | E09-04 |
| RF-24 | E05-04, E05-06 | RF-62 | E07-10, E10-08 |
| RF-25 | E06-01 a E06-09 | RF-70 | E12-01, E15-05 |
| RF-26 | E05-07 | RF-71 | E12-02 |
| RF-30 | E03-03, E07-03, E14-03 | RF-72 | E12-03 |
| RF-31 | E04-05, E07-04 | RF-73 | E12-02 |
| RF-32 | E07-03, E10-03 | RF-74 | E12-01 |
| RF-33 | E02-04, E07-05 | RF-75 | E14-02 |
| RF-34 | E05-05, E07-03 | RF-76 | E14-03 |
| RF-35 | E05-09, E06-03, E07-06 | RF-77, RF-78 | V2 (não detalhados) |
| RF-36 | E07-03, E10-03 | RF-80 | E09-03, E15-02 |
| RF-40 | E10-03, E10-07 | RF-81 | E15-01, E15-04 |
| RF-41 | E05-10, E10-02, E13-04 | RF-82 | E13-06, E15-04 |
| RF-42 | E02-03, E10-03, E10-07 | RF-83 | E15-03, E07-11 |
|  |  | RF-90 | E16-01, E16-02 |
|  |  | RF-91 | E16-03 |
|  |  | RF-92 | E11-07, E16-04 |
|  |  | RF-93 | E04-06, E16-05 |
|  |  | RF-94 | E04-09, E10-07 |
|  |  | RF-95 | E11-04, E16-05 |

| RNF | Issues | RNF | Issues |
|---|---|---|---|
| RNF-01 | E20-05, E20-03 | RNF-30 | E18-03 |
| RNF-02 | E01-05 | RNF-31 | E18-01, E11-02 |
| RNF-03 | E07-09 | RNF-32 | E18-02 |
| RNF-04 | E20-10 | RNF-33 | E18-04 |
| RNF-05 | E10-05, E13-01, E14-01 | RNF-34 | E01-02, E02-01 (Neon `aws-sa-east-1`) |
| RNF-10 | E01-07 | RNF-40 | E03-02, E20-07 |
| RNF-11 | E02-07 | RNF-41 | E03-02, E05-05, E06-09 |
| RNF-12 | E01-03, E02-01 | RNF-42 | E08-01, E08-03, E17-02 |
| RNF-20 | E02-04, E07-05, E11-03, E20-08 | RNF-50 | E01-04 |
| RNF-21 | E02-02, E20-08 | RNF-51 | E20-01, E20-02 |
| RNF-22 | E11-01, E20-08 | RNF-52 | E20-04 |
| RNF-23 | E09-01 | RNF-60 | E16-06 |
| RNF-24 | E10-05, E20-08 | RNF-70 | E20-01 |
| RNF-25 | E16-03, E18-04 | RNF-71 | E02-03 |
|  |  | RNF-72 | E01-04, E07-10 |

Telas (§8) → épicos: T0 E19; T1–T5 E07; T6 E08; T7–T8 E09; T9 E09-06 + E10-08; T10–T12 E10/E13; T13–T14 E11; T15 E09-04; T16 E12; T17 E15; T18 E17; T19 E16; T20 E18-03.

---

## 20. Questões em aberto

**Nenhuma decisão de produto ou engenharia em aberto.** As 10 questões da versão 1.0 foram fechadas assim:

| # | Questão (v1.0) | Fechamento |
|---|---|---|
| 1 | Nome e domínio | Imobiliary, `imobiliary.com.br` (D16) |
| 2 | Preço | R$ 149 / R$ 109 por assento (D17) |
| 3 | Fonte | Plus Jakarta Sans (D18) |
| 4 | Neon em SP | Plano Launch em `aws-sa-east-1`, sem mínimo (D6, seção 12) |
| 5 | API do CRECI | Não existe API conhecida; validação manual pelo admin (D24, RF-90) |
| 6 | XML dos CRMs | Importador VRSync tolerante + CSV (D15); variações tratadas na tarefa P3 |
| 7 | Licença do ANADEM | CC BY 4.0 (OpenTopography); Copernicus como reserva (D26) |
| 8 | Marcos 3D | 14, lista na seção 9.4 (D30) |
| 9 | Preço da IA | Teto de gasto por organização em vez de depender de preço por token (D27) |
| 10 | Vendido | Selo por 30 dias (D21) |

**Tarefas de preparação** (execução, não decisão; precisam estar feitas antes da data indicada):

| # | Tarefa | Responsável | Até |
|---|---|---|---|
| P1 | Verificar e registrar `imobiliary.com.br` (e `.com`); se indisponível, usar `imobiliary.app` sem mudar o nome | Fundador | S1 |
| P2 | Revisão jurídica de termos de uso, política de privacidade e contrato de operador (DPA); reunir DPAs dos suboperadores (RNF-30), incluindo WhatsMiau | Advogado(a) + fundador | S7 (antes do E18-03 e do beta) |
| P3 | Conseguir 3 arquivos XML reais exportados de Kenlo, Jetimob e Tecimob (com corretores do beta) para testes do importador | Fundador | S5 (antes do E13-01) |
| P4 | Conferir na página oficial os preços atuais dos modelos de IA usados e ajustar o teto D27 se necessário | Dev | S4 (antes do E14-01) |
| P5 | Contratar WhatsMiau, criar a instância com número dedicado da plataforma (e o número de suporte da D31) | Fundador | S4 (antes do E11-04) |
| P6 | Recrutar 10 corretores do ABC para o beta | Fundador | S8 (beta em S10–S11) |
| P7 | Confirmar a licença do ANADEM na página de download da UFRGS (se divergir, trocar para Copernicus — já previsto) | Dev | S1 (antes do E04-03) |

---

## 21. Fontes

Mapa e dados
- MapLibre GL JS releases: https://github.com/maplibre/maplibre-gl-js/releases
- MapLibre: modelo 3D com sombra via three.js: https://maplibre.org/maplibre-gl-js/docs/examples/add-a-3d-model-with-shadow-using-threejs/
- Protomaps no Cloudflare: https://docs.protomaps.com/deploy/cloudflare — custos: https://docs.protomaps.com/deploy/cost
- Planetiler: https://www.github.com/onthegomap/planetiler/blob/main/PLANET.md
- Geofabrik Brasil: https://download.geofabrik.de/south-america/brazil.html
- Overture Maps Buildings: https://docs.overturemaps.org/guides/buildings
- Google Open Buildings 2.5D Temporal: https://sites.research.google/gr/open-buildings/temporal
- ANADEM (UFRGS/ANA): https://www.ufrgs.br/hge/anadem-modelo-digital-de-terreno-mdt/
- Copernicus DEM licença: https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf
- Google Photorealistic 3D Tiles políticas: https://developers.google.com/maps/documentation/tile/policies
- Mapbox GL JS preços: https://docs.mapbox.com/mapbox-gl-js/guides/pricing/
- Cesium ion preços: https://cesium.com/platform/cesium-ion/pricing/
- supercluster: https://github.com/mapbox/supercluster
- 3DTilesRendererJS: https://github.com/NASA-AMMOS/3DTilesRendererJS

Infraestrutura
- Cloudflare Workers preços: https://developers.cloudflare.com/workers/platform/pricing/
- Cloudflare R2 preços: https://developers.cloudflare.com/r2/pricing/
- Cloudflare for SaaS planos: https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/plans/
- Cloudflare Images preços: https://developers.cloudflare.com/images/pricing/
- TanStack Start no Cloudflare: https://developers.cloudflare.com/workers/framework-guides/web-apps/tanstack-start/ — parceria: https://tanstack.com/blog/cloudflare-partnership
- Neon regiões: https://neon.com/docs/introduction/regions — preços: https://neon.com/pricing
- WhatsMiau: https://whatsmiau.dev/docs — início: https://whatsmiau.dev/docs/getting-started — webhooks: https://whatsmiau.dev/docs/webhooks
- ANADEM no OpenTopography (licença CC BY 4.0): https://opentopography.org/node/3617 — artigo: https://mdpi.com/2072-4292/16/13/2321
- CRECI-SP carta de serviços (busca de corretores): https://www.crecisp.gov.br/Files/document/69cb5c9a-ed82-492a-a7c8-911817265ca4_doc01a.pdf
- Kenlo (integração com 80+ portais): https://www.b2bstack.com.br/product/kenlo
- Importação de XML ZAP/VivaReal em outro sistema (apresenta.me): https://ajuda.apresenta.me/books/importacoes/page/como-importar-imoveis-de-um-arquivo-xml/export/pdf
- Asaas preços: https://www.asaas.com/precos-e-taxas
- Stripe Brasil preços: https://stripe.com/br/pricing
- WhatsApp Business preços: https://developers.facebook.com/docs/whatsapp/pricing
- Nominatim política de uso: https://operations.osmfoundation.org/policies/nominatim/
- Google Maps preços: https://developers.google.com/maps/billing-and-pricing/pricing
- Resend preços: https://resend.com/pricing
- Anthropic preços: https://platform.claude.com/docs/en/about-claude/pricing

Mercado, concorrentes e legal
- VRSync (Grupo OLX): https://developers.grupozap.com/feeds/vrsync/elements/listing.html
- Airbnb localização aproximada: https://www.airbnb.com/help/article/2141/how-will-my-listings-location-be-shown-on-the-map
- Tecimob preços: https://tecimob.com.br/precos
- Kenlo no B2B Stack: https://www.b2bstack.com.br/product/kenlo-imob
- Imoview no B2B Stack: https://www.b2bstack.com.br/product/imoview-crm/avaliacoes?page=10
- Loft para imobiliárias: https://loft.com.br/para-imobiliarias/?p=7268
- Zillow 3D Home: https://zillow.com/z/3d-home
- Zillow busca em linguagem natural: https://zillow.mediaroom.com/2024-09-04-Zillows-AI-powered-home-search-gets-smarter-with-new-natural-language-features
- Realtor.com indicador de ruído: https://www.rismedia.com/2020/03/09/its-oh-so-quiet-realtor-com-new-noise-indicator-enables-home-shoppers-to-understand-property-noise-level
- Grupo OLX usa IA nos anúncios: https://www.bloomberglinea.com.br/tech/dono-de-zap-e-vivareal-grupo-olx-usa-ia-para-acelerar-giro-de-imoveis-e-elevar-margem/
- DataZAP jornada do consumidor: https://datazap.com.br/wp-content/uploads/2022/03/202108_jornada_do_consumidor_locacao_final.pdf
- Lei 6.530/78: https://www.planalto.gov.br/ccivil_03/leis/l6530.htm
- Manual de divulgação CRECISP: https://new.crecisp.gov.br/Media/Requerimentos/MANUAL%20DE%20DIVULGA%C3%87%C3%83O-REV00-20230721041255.pdf
- CDC: https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm
- LGPD: https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm
- Cartilha LGPD CRECISP: https://crecisp.gov.br/Files/Document/205c5ba2-3ab5-434e-8348-222a24ddcd68_cartilhalgpd.pdf
- Número de corretores (COFECI/DataZAP 2025): https://paraibabusiness.com.br/brasil-ja-conta-com-650-mil-corretores-de-imoveis-aponta-pesquisa/

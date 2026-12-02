# E18 — LGPD e conformidade

Milestone: **M1** (checagens legais base), **M3** (consentimento, regra de IA) e **M6** (páginas e retenção) · Trilha: **E (Plataforma)** · Área de código: `apps/web/src/routes/(site)/{privacidade,termos,suboperadores,meus-dados}`, `apps/jobs/src/retention`, `packages/shared/src/consent`
Referências no PRD: §15 (RNF-30 a RNF-34), §16, RF-56, tarefa P2

**Objetivo:** cumprir LGPD, CRECI e CDC de forma verificável, sem atrapalhar a experiência.
**Escopo:** registro de consentimento, direitos do titular, páginas legais, retenção, auditoria, atribuições de dados abertos, checagens legais automáticas.
**Entrega esperada:** auditoria interna de conformidade (checklist §16) aprovada antes do beta; textos revisados pela tarefa P2.
**Não fazer:** redigir textos jurídicos finais sem revisão (P2); banner de cookies (D28 dispensa).

---

### E18-01 Registro de consentimento
- **Objetivo:** prova de cada consentimento.
- **Escopo:** textos versionados (finalidade do contato, marketing, opt-in de avisos do corretor); gravação de versão, data, finalidade, ip_hash junto do lead/usuário; componente de checkbox padrão (desmarcado).
- **Entrega esperada:** cada lead tem consentimento rastreável (teste).
- **Não fazer:** checkbox pré-marcado.
- **Depende de:** E02-01 · **RF/RNF:** RNF-31 · **Tamanho:** S · **Milestone:** M3

### E18-02 Direitos do titular
- **Objetivo:** atender pedidos em minutos.
- **Escopo:** página "Meus dados" (pedido por e-mail/telefone com código de verificação): acesso, correção, exclusão, portabilidade; encaminha ao controlador (corretor) e registra prazo; corretor resolve no painel; exclusão anonimiza lead e eventos.
- **Entrega esperada:** pedido de exclusão concluído ponta a ponta.
- **Não fazer:** excluir dados necessários a obrigação legal (notas fiscais).
- **Depende de:** E18-01, E11-05 · **RF/RNF:** RF-56, RNF-32 · **Tamanho:** M

### E18-03 Páginas legais
- **Objetivo:** transparência.
- **Escopo:** privacidade, termos de uso (inclui declaração de direito sobre as fotos), contrato de operador (DPA) aceito no cadastro, lista de suboperadores (Cloudflare, Neon, Resend, Asaas, Anthropic, Sentry, PostHog, WhatsMiau).
- **Entrega esperada:** textos finais da P2 publicados; aceite registrado com versão.
- **Não fazer:** textos copiados de outros serviços.
- **Depende de:** tarefa P2 · **RF/RNF:** RNF-30 · **Tamanho:** S · **Milestone:** M6

### E18-04 Retenção e auditoria
- **Objetivo:** guardar só o necessário.
- **Escopo:** job diário: leads sem contato há 24 meses anonimizados (prazo configurável pelo controlador), logs técnicos 90 dias, exportações 90 dias após cancelamento (a lixeira de imóveis de 30 dias é do E10-06); `audit_log` para suporte, exportações e exclusões.
- **Entrega esperada:** testes com tempo simulado.
- **Não fazer:** reter dados "por precaução".
- **Depende de:** E02-01 · **RF/RNF:** RNF-25, RNF-33 · **Tamanho:** S · **Milestone:** M6

### E18-05 Checagens legais automáticas
- **Objetivo:** impedir publicação fora da lei por descuido.
- **Escopo:** testes/regras: CRECI presente e com destaque em vitrine e ficha (RF-03, RF-15); distâncias sempre com "linha reta"; texto de IA sem números fora dos dados; atribuições de dados (OSM ODbL, Overture, ANADEM/Copernicus) visíveis no mapa.
- **Entrega esperada:** suíte roda no CI e bloqueia merge quando falha. As regras nascem na S2 contra o protótipo/seed e passam a valer para as telas reais conforme E07-01, E07-04 e E05-07 ficam prontos (M1); a regra do texto de IA entra junto com o E14-02 (M2/M3).
- **Não fazer:** checagem manual como única garantia.
- **Depende de:** E01-03 · **RF/RNF:** §16 · **Tamanho:** S · **Milestone:** M1 (regras base) e M3 (regra de IA)

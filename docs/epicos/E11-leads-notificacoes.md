# E11 — Leads, visitas e notificações

Milestone: **M3** · Trilha: **D (Conversão e negócio)** · Área de código: `apps/web/src/routes/(painel)/{leads,visitas}`, `apps/web/src/server/leads`, `apps/web/src/routes/api/v1/{leads,visits,unlock,reports}`, `apps/web/src/routes/api/webhooks/whatsmiau`, `apps/jobs/src/notify`, `packages/shared/src/notify`
Referências no PRD: §6.6, §7.1, §7.5, D3, D13, D22, RF-50 a RF-57, RF-92, RNF-22, RNF-31

**Objetivo:** nenhum interessado se perde: o contato é registrado, chega ao corretor em até 1 minuto pelo WhatsApp e pode ser acompanhado no painel.
**Escopo:** captura via WhatsApp, pedido de visita, desbloqueio de localização, canal de notificações (WhatsMiau + e-mail + push), painel de leads, agenda de visitas, denúncia.
**Entrega esperada:** fluxos 7.1 (contato) e 7.5 completos; aviso de lead entregue em < 1 min p95; queda do WhatsMiau não perde nenhum aviso (e-mail e push continuam).
**Não fazer:** chatbot ou automação de conversa com o visitante (D13); conectar o WhatsApp do corretor (D22); WhatsApp Cloud API ativa (fica pronta só como implementação alternativa).

---

### E11-01 Contato por WhatsApp
- **Objetivo:** registrar o lead antes de abrir a conversa.
- **Escopo:** `POST /api/v1/leads/whatsapp` registra lead (imóvel, origem, UTM, horário, ip_hash) e devolve URL `wa.me/55{numero}?text=` com título e link do imóvel; Turnstile invisível; limite de taxa por IP; responsável conforme regra de distribuição (E12-03, padrão: responsável do imóvel).
- **Entrega esperada:** clique → WhatsApp aberto em < 500 ms; lead visível no painel.
- **Não fazer:** pedir dados do visitante neste fluxo (ele já está identificado no WhatsApp).
- **Depende de:** E02-06, E07-03 · **RF/RNF:** RF-50, RNF-22 · **Tamanho:** S

### E11-02 Pedido de visita
- **Objetivo:** visita pedida em 3 campos.
- **Escopo:** nome, WhatsApp, dia e período; validação; consentimento: finalidade explícita + checkbox de marketing separado e desmarcado; registro de versão do texto (E18-02); confirmação na tela.
- **Entrega esperada:** visita criada e aviso disparado; teste de consentimento gravado.
- **Não fazer:** calendário com horários do corretor (V2).
- **Depende de:** E11-01, E18-01 · **RF/RNF:** RF-51, RNF-31 · **Tamanho:** S

### E11-03 Desbloqueio da localização exata
- **Objetivo:** exato só para quem se identificou (D3) e prova de apresentação.
- **Escopo:** botão na ficha → nome + WhatsApp → `POST /api/v1/unlock/{listingId}` cria lead (origem `localizacao`) + `location_unlock` e devolve coordenada exata e token de sessão; limite por IP/dia; o mapa então mostra o ponto e o prédio.
- **Entrega esperada:** sem registro, nenhuma rota devolve a coordenada (teste); registro auditável por imóvel.
- **Não fazer:** liberar para todos os imóveis da vitrine de uma vez.
- **Depende de:** E02-04, E11-01 · **RF/RNF:** RF-53, RNF-20 · **Tamanho:** S

### E11-04 Canal de notificações
- **Objetivo:** aviso em até 1 minuto, com reservas.
- **Escopo:** interface `NotificationChannel` (packages/shared) e implementações: WhatsMiau (número da plataforma; só para corretores com opt-in; mensagem curta com nome do interessado, imóvel e link), e-mail (Resend, domínio com SPF/DKIM/DMARC) e Web Push (assinaturas do PWA, E09-05); fila `notify.send` com retentativas exponenciais; se WhatsApp falhar, garante e-mail + push e alerta o admin; validação do webhook do WhatsMiau por segredo em header; monitor de sessão (`connection.update`) alimentando o E16-05; implementação alternativa `CloudApiChannel` com testes, desligada.
- **Entrega esperada:** p95 < 60 s do lead ao WhatsApp no ambiente de preview; teste de falha do WhatsMiau com entrega por e-mail/push.
- **Não fazer:** mensagens de marketing pelo número da plataforma; envio para quem não deu opt-in.
- **Depende de:** E02-06, E09-05, tarefa P5 · **RF/RNF:** RF-52, RF-57, D22 · **Tamanho:** L

### E11-05 Painel de leads
- **Objetivo:** acompanhar cada interessado.
- **Escopo:** lista com status (novo, em atendimento, visita marcada, perdido, fechado), origem, imóvel, responsável, notas e histórico (`lead_event`), filtros, exportar CSV; resumo diário opcional por e-mail.
- **Entrega esperada:** mudar status em 1 clique; CSV abre no Excel com acentos corretos.
- **Não fazer:** funil com automações (V2).
- **Depende de:** E11-01, E09-02 · **RF/RNF:** RF-54 · **Tamanho:** M

### E11-06 Agenda de visitas
- **Objetivo:** visita marcada e confirmada sem ligação.
- **Escopo:** lista/calendário semanal; corretor confirma data e hora → visitante recebe link de confirmação sem login (`POST /api/v1/visits/{token}/confirm`) (e-mail e mensagem pronta para o corretor enviar no WhatsApp dele); status confirmada/cancelada/realizada.
- **Entrega esperada:** fluxo completo em teste ponta a ponta.
- **Não fazer:** sincronizar com Google Agenda (V2).
- **Depende de:** E11-02 · **RF/RNF:** RF-55 · **Tamanho:** S

### E11-07 Denúncia de anúncio
- **Objetivo:** visitante sinaliza problema (combate a golpe e anúncio-isca).
- **Escopo:** link discreto na ficha: "indisponível", "informação errada", "suspeita de golpe" + detalhe opcional; Turnstile; vai para a fila de moderação (E16-04) e avisa o corretor.
- **Entrega esperada:** denúncia aparece no admin.
- **Não fazer:** remoção automática por denúncia.
- **Depende de:** E07-03 · **RF/RNF:** RF-92 · **Tamanho:** S

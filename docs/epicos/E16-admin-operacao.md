# E16 — Admin e operação

Milestone: **M4** (E16-01 antecipado para o M2) · Trilha: **E (Plataforma)** · Área de código: `apps/web/src/routes/(admin)`, `apps/web/src/server/admin`
Referências no PRD: §6.11, D24, D31, RF-90 a RF-95, RNF-25, RNF-60

**Objetivo:** o fundador opera a plataforma sozinho no início: valida CRECI, atende, modera e acompanha mapa e WhatsApp.
**Escopo:** fila de CRECI, organizações, acesso de suporte auditado, moderação, cobertura do mapa, sessão do WhatsMiau, custo de IA, ajuda ao cliente.
**Entrega esperada:** todas as rotinas da operação diária possíveis pelo admin, protegidas por 2FA.
**Não fazer:** painel de BI; ferramentas de marketing; editar dados de cliente sem consentimento.

---

### E16-01 Fila de validação de CRECI
- **Objetivo:** aprovar ou recusar em até 1 dia útil.
- **Escopo:** fila com dados informados, link direto para a busca pública de corretores do CRECI da UF, aprovar/recusar com motivo (`creci_review`); aprovação dispara: vitrine pública, início do teste (E15-02), e-mail e WhatsApp; alerta quando um item passa de 1 dia útil.
- **Entrega esperada:** do cadastro à aprovação testado ponta a ponta.
- **Não fazer:** raspagem automática do site do CRECI.
- **Depende de:** E09-03 · **RF/RNF:** RF-90, D24 · **Tamanho:** S · **Milestone:** M2 (necessário para testar o onboarding)

### E16-02 Organizações
- **Objetivo:** visão geral dos clientes.
- **Escopo:** lista com plano, status de pagamento, nº de imóveis, último acesso, cobertura; detalhe somente leitura.
- **Entrega esperada:** busca por nome, CRECI e slug.
- **Não fazer:** editar dados do cliente.
- **Depende de:** E15-01 · **RF/RNF:** RF-90 · **Tamanho:** S

### E16-03 Acesso de suporte auditado
- **Objetivo:** ajudar o cliente sem violar dados.
- **Escopo:** cliente concede acesso temporário (24 h) no painel via `org.grantSupportAccess` (tela de perfil do E09; tabela `support_grant`); admin entra via `admin.enterSupport` "como suporte" com faixa visível; tudo registrado em `audit_log`; acesso expira sozinho.
- **Entrega esperada:** testes de concessão, expiração e auditoria.
- **Não fazer:** acesso sem consentimento.
- **Depende de:** E09-02 · **RF/RNF:** RF-91, RNF-25 · **Tamanho:** S

### E16-04 Moderação
- **Objetivo:** resolver denúncias.
- **Escopo:** fila de `report` com contexto; ações: arquivar, pedir correção ao corretor, pausar anúncio, suspender organização (com motivo e auditoria).
- **Entrega esperada:** cada ação registrada e comunicada ao corretor.
- **Não fazer:** excluir anúncio do cliente.
- **Depende de:** E11-07 · **RF/RNF:** RF-92 · **Tamanho:** S

### E16-05 Mapa, WhatsApp e custos
- **Objetivo:** saúde dos serviços críticos num só lugar.
- **Escopo:** cobertura (municípios, versões, fila de expansão, erros, `admin.reprocessCoverage`); marcação de organizações `beta` (`admin.setBeta`); status da sessão do WhatsMiau com alerta por e-mail ao cair e instruções de reconexão por QR; custo de IA por organização (E14-01).
- **Entrega esperada:** simular queda da sessão gera alerta em < 5 min.
- **Não fazer:** controlar o WhatsApp de clientes.
- **Depende de:** E04-09, E11-04, E14-01 · **RF/RNF:** RF-93, RF-95 · **Tamanho:** S

### E16-06 Ajuda ao cliente
- **Objetivo:** suporte acessível sem nova ferramenta paga.
- **Escopo:** botão "Ajuda" no painel com base de ajuda (páginas estáticas no próprio app) e link `wa.me` para o WhatsApp de suporte do Imobiliary (número de atendimento humano, diferente do número de avisos); prazo de resposta exibido: até 1 dia útil (D31).
- **Entrega esperada:** 10 artigos iniciais (cadastro, fotos, localização, importação, domínio, plano, cancelamento, leads, equipe, privacidade).
- **Não fazer:** chat de terceiros embutido (seria mais um suboperador de dados).
- **Depende de:** E03-04 · **RF/RNF:** RNF-60, D31 · **Tamanho:** S

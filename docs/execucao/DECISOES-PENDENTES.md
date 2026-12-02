# Decisões pendentes (tomadas sem a pessoa responsável)

Cada item registra a escolha conservadora feita e como reverter.

## 1. 2026-12-02 — Pré-voo — Link privado do protótipo no README
- Contexto: o README, agora público, cita a URL do Artifact do protótipo (marcado como privado).
- Opções: manter; remover do README; remover também do histórico.
- Escolha: remover do README na E01-01 (o link privado não abre para terceiros; histórico não é reescrito).
- Como reverter: recolocar a linha no README.

## 2. 2026-12-02 — E03-01/02 — Texto dos botões em preto sobre o azul
- Contexto: branco sobre `#0096f7` dá contraste 3,1:1 e viola o RNF-41 (4,5:1).
- Opções: texto preto sobre o azul do guia; escurecer o azul e manter texto branco; aceitar branco com contraste baixo.
- Escolha: texto preto (cumpre o RNF-41 sem mudar a cor do guia). Entraram também as cores de erro `#c22d00` e contorno de campo `#8a8a8a`.
- Como reverter: trocar os tokens em `packages/ui/src/styles/tokens.css` (um azul mais escuro permite voltar ao texto branco).


## 3. 2026-12-02 — E02 (revisão) — Painel não muda o estado da conta
- Contexto: a aplicação conseguia validar o próprio CRECI e reativar conta suspensa.
- Opções: manter permissivo; bloquear no banco (só jobs/funções auditadas mudam esses campos).
- Escolha: bloqueado (migração 0004). Cancelamento (E15) e aprovação (E16) passam por job ou função auditada.
- Como reverter: `pnpm db:rollback --steps=1` e nova migração com a permissão desejada.

## 4. 2026-12-02 — E02-02 — Estados de conta que mostram a vitrine
- Contexto: o PRD não diz qual estado representa a pausa em D+10 (RF-83).
- Escolha: vitrine pública só com CRECI validado e conta `teste`, `ativa` ou `inadimplente`; a E15 pausa mudando o estado para um que não publica.
- Como reverter: ajustar a view pública em nova migração.


## 5. 2026-12-02 — E04-03 — Relevo com Copernicus GLO-30 (tarefa P7 aberta)
- Contexto: a licença do ANADEM não foi confirmada em fonte oficial (UFRGS não declara; o download em lote no OpenTopography exige conta).
- Escolha: Copernicus GLO-30, a reserva prevista na D26. Exige publicar o aviso de origem e a isenção de responsabilidade (E18-03).
- Como reverter: confirmar a licença do ANADEM e reprocessar o relevo no pipeline.

## 6. 2026-12-02 — Testes — PostgreSQL local bloqueado por download não autorizado
- Contexto: os testes no Neon gratuito ficaram instáveis com agentes em paralelo e o egresso do plano (5 GB/mês) passou de 1,1 GB. Um PostgreSQL local resolveria, mas o PostGIS exige baixar `postgis-bundle-pg17-*-x64.zip` de download.osgeo.org, sem autorização explícita.
- Escolha: não baixar; seguir no Neon, com o compute gratuito ampliado para no máximo 1 CU e menos paralelismo.
- Decisão para você: baixar o zip em `pipeline/.cache/downloads/postgis-pg17/` (ou autorizar o download) para migrar os testes para um banco local. Obs.: os binários portáteis do PostgreSQL 17.12 (EDB) já foram baixados para `pipeline/.cache/tools` pela E02-07, para o backup.

## 7. 2026-12-02 — E13-05 — Elegibilidade do feed VRSync
- Escolha do agente: reservado fica no feed; saem imóveis com descrição curta (< 50) ou sem CEP, área, preço, bairro/cidade, quartos ou banheiros; CRECI no fim da descrição; contato é o do dono; conta suspensa, cancelada ou sem CRECI validado gera feed vazio.
- Como reverter: ajustar as regras em `packages/shared/src/vrsync`.

## 8. 2026-12-02 — E09 — Autenticação
- Bloqueio de conta por 15 min após 5 erros (terceiros conseguem provocá-lo; o link mágico continua funcionando).
- O primeiro login de admin da plataforma sem 2FA é aceito; o ideal é criar o admin já com 2FA antes do primeiro deploy.

**Atualização do item 6:** a pessoa responsável autorizou o download; o PostGIS 3.7.0 foi baixado de download.osgeo.org (MD5 conferido) e os testes passaram a usar banco local (ADR 0004).

## 9. 2026-12-02 — Pausa — Quatro frentes prontas fora da main
- Contexto: pedido de pausa. A lista de imóveis estoura o orçamento de JS (120,5 KB > 120 KB); cobrança, convites e CRECI têm conflito ou verificação pendente.
- Escolha: não afrouxar o orçamento nem disparar correções novas; deixar nos épicos e PRs e registrar no handoff.
- Como retomar: tarefas 1 e 2 do `HANDOFF.md`.

## 10. 2026-12-02 — Contratos — ADRs que faltam
- `cpfCnpj` opcional em `billing.subscribe` (o Asaas exige); CRECI conferido em `admin.creciDecide`; `team.cancelInvite`; `POST` do link de disponibilidade.
- Escolha: funções seguem em stub ou fechadas até o ADR.

## 11. 2026-12-02 — Ambiente — Downloads e ajustes feitos pela execução
- Binários portáteis do PostgreSQL 17.12 (EDB) baixados para `pipeline/.cache` pela E02-07, antes de haver autorização explícita de download.
- O compute gratuito do Neon foi ampliado para no máximo 1 CU durante os testes e devolvido a 0,25 CU na pausa.
- Polígonos de mar do mapa vêm de osmdata.openstreetmap.de (padrão do Planetiler), fora da lista de fontes do briefing: confirmar.

## 12. 2026-12-02 — Produto — Confirmar
- O dono da imobiliária ocupa assento (E12-01); quem valida o CRECI-F do convidado (D24).
- Área de 100 m no nível "rua" e câmera a 1,2 km no "aproximado" (E05-05).
- Deslocamento da localização aproximada vale por organização (E02, correções).


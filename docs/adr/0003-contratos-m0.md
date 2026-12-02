# ADR 0003 — Contratos do M0 (PRD §10.5)

Data: 2026-12-02 · Estado: aceito. **O §10.5, completado por este ADR, fica congelado a partir da mesclagem do PR #14 (E02-06).** Mudança posterior exige novo ADR (§19.6).

## Contexto
O §10.5 lista rotas, funções, webhooks e eventos, mas não fixa todos os formatos e não cobre dois fluxos: o corretor resolver pedidos do titular (E18-02) e gerar a exportação completa (E13-06). O E02-06 escreveu os contratos em `packages/shared/src/contracts`, que é a referência dos campos.

## Decisão

### Pontos interpretados
| Ponto | Escolha |
|---|---|
| `GET /vitrine/listings.geojson` | `properties` é o `ListingCard`, recorte público de `ListingPublic`: menos dados e menos bytes (§9.5). A ficha usa `GET /listings/{id}` |
| `leads.*` e `visits.*` | Ambos têm `list`, `get`, `setStatus`, `addNote`, `exportCsv`; `confirm` só em `visits` |
| `imports.*` e `exports.*` | `uploadFile` (etapas `preparar` e `concluir`) e `setFeedUrl` em `imports`; `requestFullExport` em `exports`; `report` nos dois |
| `coverage.published` | Leva `status` `publicado` (com `versao`) ou `erro`, como o webhook do pipeline informa |
| `listing.changed` e `listing.published` | O E04-09 consome os dois, como já roteado em `apps/jobs`; o E07-04 só `published` |

### Pontos completados
- Opcionais além da tabela: `utm` em `POST /visits` e `POST /unlock/{listingId}` (E08-04) e `turnstileToken` em `POST /privacy/requests` (RNF-22). Em `/leads/whatsapp`, `utm` ausente vale `{}`.
- Erro: `{ code, message, campos? }`, com códigos e status em `ERRORS`. Sucesso é 200, salvo `POST /visits` (201) e `POST /events` (204).
- Webhooks: `asaas-access-token`; `x-webhook-secret` (WhatsMiau); `x-pipeline-signature: sha256=<hex>`, HMAC-SHA256 do corpo bruto.
- Filas: envelope `{ v: 'v1', id, tipo, ocorridoEm, dados }`; nos crons, `dados` é `{ scheduledTime }`. `notify.send` leva destinatário e modelo; só o código de verificação carrega contato.
- `coverage.json` (`CoverageManifest`): `geradoEm`, `atribuicoes`, `base` (arquivo da base Brasil ou `null`) e `municipios[]` com `codigoIbge`, `nome`, `uf`, `versao`, `bbox` [O, S, L, N] e `arquivos` `{ base, predios, dem, arvores | null }`.
- Tiles: `y` aceita extensão e `z` vai até 26.
- `<MapView>`: além do §10.5.4, `onReady`, `pickValue` e `resolveNearestStreet`; `registerImmersion` e `onQualityChange` devolvem a função de cancelamento; sol em azimute e elevação, em graus.
- Sem função própria: equipe em `org.get`; números do painel em `listings.list` e `get`; andamento da IA em `ai.usage`; legenda de foto em `listings.updateStep` (etapa `fotos`); `admin.reports` lista e decide; `notifications.preferences` lê e altera; envio de logo e avatar volta em `org.update` e `profile.update`.
- `visits.setStatus` aceita `confirmada`, `cancelada` e `realizada`.

### Lacunas fechadas
- `privacy.list` e `privacy.resolve` (E18, só gestor): pedidos verificados, com prazo e leads do contato. `resolve` marca resolvido ou recusado (com motivo), aceita a correção dos dados e devolve CSV em acesso e portabilidade; em exclusão, anonimiza.
- Evento `export.run` `{ orgId, exportJobId }`: produz e consome o E13, disparado por `exports.requestFullExport`. O aviso ao fim é `notify.send` (`exportacao_pronta`).

## Impacto nas trilhas
| Trilha | O que muda |
|---|---|
| E01 | Em `apps/jobs`: criar a fila `export.run` (eventos, roteador e `wrangler.jsonc`), publicar com `queueMessage` (o cron hoje envia sem envelope) e validar com `QueueMessage`. Em `apps/web`: ligar os stubs (passo a passo no PR #14) |
| E04, E05 | E04-06 publica `coverage.json` no formato acima; E05 implementa os tipos do mapa |
| E07, E08 | Vitrine lê `ListingCard` no GeoJSON; UTMs seguem até visita e desbloqueio |
| E13 | Exportação completa assíncrona por `export.run` |
| E18 | Tela do painel usa `privacy.*`; os leads são achados pelo hash do contato e o motivo da recusa vai para o `audit_log` |
| E02 | Nenhuma migração: `privacy_request` e `export_job` bastam |

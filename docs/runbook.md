# Runbook

## Backup e restauração do banco (E02-07, RNF-11)

Metas: perder no máximo 24 h de dados (RPO) e voltar em até 4 h (RTO). O backup próprio é a garantia; a restauração instantânea do Neon é bônus.

### O que o backup tem

`pg_dump` em formato `custom` (comprimido) do banco inteiro: `public`, `vitrine`, `migracao` e `app`. O `app` guarda o segredo e as âncoras da localização: sem eles, os pontos publicados mudariam. Cada backup são dois objetos:

- `db/<id>/dump.pgc`
- `db/<id>/manifest.json`, gravado por último: contagem e soma de cada tabela e o catálogo (donos, RLS, políticas, privilégios, funções, gatilhos). Backup sem manifesto não terminou.

Fora do backup: papéis e logins do servidor (a restauração recria os papéis; os logins, ver abaixo), arquivos do R2 (fotos, exportações) e filas.

O dump tem dados pessoais, hashes de senha e o segredo da localização: o bucket é privado e separado do de fotos, e cópias baixadas são apagadas depois do uso.

### Preparar a máquina

Precisa do cliente do PostgreSQL 17 (`pg_dump`, `pg_restore`, `psql`).

- Windows: `pnpm db:pg-tools` baixa os binários portáteis oficiais (EDB, indicados em <https://www.postgresql.org/download/windows/>) de <https://get.enterprisedb.com/postgresql/postgresql-17.12-2-windows-x64-binaries.zip>, confere o SHA-256 publicado e extrai em `pipeline/.cache/tools/` do checkout principal (`PIPELINE_CACHE` muda o lugar). São 370 MB de download.
- Outros sistemas: pacote `postgresql-client-17` ou `PG_BIN=<pasta dos binários>`.

Os testes de backup de `packages/db` usam os mesmos binários.

### Fazer backup

| Comando | O que faz |
|---|---|
| `pnpm db:backup` | Faz um backup do banco da `DATABASE_URL` (dono) e aplica a retenção |
| `pnpm db:backup --daily [--hour=5]` | Fica ligado e faz um por dia, às 5h UTC (2h em São Paulo) |
| `pnpm db:backup --list` | Lista os backups |
| `pnpm db:backup --check` | Avisa (e sai com erro) se não há backup completo nas últimas 26 h |

Destino hoje: bucket `imobiliary-dev-backups` do R2 local (`pipeline/.cache/r2`; `--persist-to=<pasta>` muda). Retenção: apaga o que passou de 30 dias, nunca o último backup completo.

### Agendar

O `pg_dump` não roda num Worker: o relógio é de fora. Use um dos dois:

- processo ligado: `pnpm db:backup --daily`;
- agendador do sistema chamando `pnpm db:backup`. No Windows (quem opera a máquina executa uma vez):
  `schtasks /Create /SC DAILY /ST 02:00 /TN "Imobiliary backup" /TR "cmd /c cd /d C:\caminho\do\repo && pnpm db:backup"`.
  No Linux (`crontab -e`, relógio em UTC): `0 5 * * * cd /srv/imobiliary && pnpm db:backup`.

### Avisos de falha

Backup ou retenção que falha gera um aviso (`BackupNotifier`, tipo `falha`), sem senha nem string de conexão, e o comando sai com erro. Hoje o aviso vai para a saída de erro e para `pipeline/.cache/backups/alertas.jsonl`.

A falta de execução (máquina desligada, agendamento perdido) não gera `falha`: quem pega é a vigia (tipo `atrasado`), por `pnpm db:backup --check` ou por `watchBackups` em `apps/jobs/src/backup`.

| Aviso | O que olhar |
|---|---|
| `pg_dump não encontrado` | `pnpm db:pg-tools` ou `PG_BIN` |
| Erro de conexão | `DATABASE_URL`, estado do projeto no Neon |
| `permission denied` | A conexão precisa ser a do dono do banco |
| `atrasado` | Se o agendamento rodou; rode `pnpm db:backup` na mão |

### Restaurar (passo a passo)

A restauração cria um banco **novo** e nunca grava por cima de um existente. Não usa a `DATABASE_URL`.

1. No Neon, crie uma branch nova a partir da principal (console → Branches → New branch). Projeto perdido: crie um projeto PostgreSQL 17 na mesma região, com o dono `neondb_owner`.
2. Copie a conexão **direta** do dono nessa branch e defina-a só no terminal, sem gravar em arquivo:
   PowerShell: `$env:RESTORE_DATABASE_URL = '<conexão>'`; bash: `export RESTORE_DATABASE_URL='<conexão>'`.
3. Escolha o backup: `pnpm db:backup --list`.
4. Restaure: `pnpm db:restore [--backup=<id>] [--database=<nome>]` (padrão: o último, no banco `imobiliary_restore_<id>`).
5. O comando só termina com sucesso se contagens, somas e catálogo baterem com o manifesto. Se falhar, apaga o banco que criou. Se for interrompido, ou avisar que não conseguiu apagar, apague o banco na mão: nunca aponte nada para uma restauração que não terminou com sucesso.
6. Limpe a variável (`Remove-Item Env:RESTORE_DATABASE_URL` ou `unset RESTORE_DATABASE_URL`).

Teste de restauração (faça todo mês): passos 1 a 6 e apague a branch.

### Voltar a produção para o banco restaurado

1. Pause a escrita (vitrine e painel em manutenção, filas paradas).
2. Restaure como acima.
3. Logins: numa branch do mesmo projeto, os existentes valem. Em projeto novo, gere-os com a `DATABASE_URL` apontando para o banco restaurado: `pnpm db:logins --rotate` (grava no `.dev.vars` desse checkout; use um checkout separado).
4. Aponte as configurações do Hyperdrive (cache desligado, ver `docs/db.md`) e os segredos para o banco restaurado.
5. Refaça o que aconteceu depois do backup e não pode se perder: pedidos de exclusão de titulares (LGPD) e revogações de consentimento atendidos nesse intervalo, e a conciliação das cobranças com o Asaas.
6. `pnpm db:migrate` se o código tiver migrações mais novas que o backup.
7. Confira uma vitrine, um login e `pnpm db:backup`.

### Teste registrado (02/12/2026)

- Backup do `neondb` (dados de demonstração) para o R2 local: 0,4 MB, 44 tabelas, 2.302 linhas, 3,5 s.
- Restauração no banco `imobiliary_restaurado` de uma branch Neon nova: 7,2 s; dados e catálogo iguais; os 208 pontos publicados idênticos aos da origem, 143 âncoras, view pública com o dono `imobiliary_vitrine`. Branch apagada em seguida.
- `packages/db/test/backup.test.ts` repete o ciclo com `pg_dump` e `pg_restore` de verdade num banco temporário.

Os tempos são de um banco pequeno; o RTO precisa ser medido de novo com o volume real. O dump passa inteiro pela memória ao gravar e ler o armazenamento: reveja antes de passar de algumas centenas de MB.

### Depende do primeiro deploy

Nada disto existe ainda; até lá não há backup de produção.

1. **Máquina que roda o `pg_dump`** (VM com cron ou, quando houver CI, um agendamento dele), com a `DATABASE_URL` de produção como segredo.
2. **Bucket R2 remoto de backups**, privado, e um `BackupStore` pela API S3 do R2 (hoje só há o local e o de memória). Regra de ciclo de vida de 30 dias no bucket como segunda trava.
3. **Canal real do aviso**: um `BackupNotifier` que entregue por e-mail ou WhatsApp à plataforma (E11-04). Um modelo próprio em `notify.send` muda contrato e pede ADR.
4. **Vigia no Worker**: ligar `watchBackups` a um cron de `apps/jobs`, com o binding do bucket de backups.
5. **Restauração num projeto Neon sem os papéis** (o teste usou uma branch, que já os tem; os papéis são criados pelos mesmos blocos das migrações 0002 e 0003) e medição do RTO.
6. Decidir se o dump também é cifrado antes do upload (o R2 já cifra em repouso).

## Cache de edge da vitrine (E07-09, RNF-03)

Carteira (`/api/v1/vitrine/listings.geojson`) e ficha (`/api/v1/listings/{id}`) ficam 60 s no edge, com chave por host e marcas `vitrine` e `org-<id>`. Pedido com cookie ou `Authorization` não usa o cache. `x-vitrine-cache` na resposta: `HIT`, `MISS`, `BYPASS` ou `DEMO`.

`listing.changed` e `listing.published` invalidam a organização; `coverage.published` invalida todas. Estado da conta e perfil não têm evento: valem em até 60 s.

- **Local:** o purge grava um marcador na Cache API. Só alcança o app se os dois Workers dividirem o cache (mesmo processo, como em `apps/web/test/vitrine.test.ts`); em processos separados, vale o prazo de 60 s.
- **Primeiro deploy:** `wrangler secret put CF_PURGE_ZONE_ID` e `CF_PURGE_TOKEN` (token só com *Cache Purge* na zona) em `apps/jobs`. Sem eles o purge não sai do data center dos jobs. O plano Free aceita 5 pedidos de purge por minuto (rajada de 25): uma importação grande esgota isso, as mensagens voltam e o prazo de 60 s cobre o atraso.

## Painel instalável e Web Push (E09-05, RF-52)

- **Chaves VAPID locais:** `pnpm --filter @imobiliary/web vapid` grava o par no `.dev.vars` da raiz, sem imprimir. `pnpm dev` leva as chaves ao Worker; `pnpm preview` usa um par descartável. Sem chaves, a tela não oferece os avisos.
- **No deploy:** gerar um par próprio e gravar `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e, opcionalmente, `VAPID_SUBJECT` (`mailto:` do suporte) com `wrangler secret put` no Worker do app e no dos jobs (E11-04). Trocar o par invalida todas as inscrições.
- **Ícones e manifesto:** `pnpm --filter @imobiliary/web pwa` regenera `apps/web/public/pwa/` a partir dos tokens.
- **Service worker** (`apps/web/public/sw-painel.js`): só no domínio raiz; guarda apenas `/assets/` e `/pwa/`. Ao mudar o que ele guarda, troque o nome do cache. Tela nova na raiz do grupo `(painel)` entra na lista `TELAS` (o teste `pwa.test.ts` cobra).
- **Provas locais:** `pnpm --filter @imobiliary/web test:e2e` (instalabilidade pelo Chromium, inscrição e entrega com serviço de push falso).
- **Conferência em aparelho (pendente do primeiro deploy, exige HTTPS):** no Android, abrir `/painel` no Chrome, instalar, ativar os avisos e receber um envio real; no iPhone (iOS 16.4+), Safari › Compartilhar › Adicionar à Tela de Início, abrir pelo ícone, entrar e ativar os avisos.

## Avisos: fila `notify.send` (E11-04, RF-52, RF-57)

- **Canais:** WhatsApp (só quem deu opt-in), e-mail (Resend) e Web Push, todos ao mesmo tempo. WhatsApp que não entrega faz sair e-mail e notificação, mesmo desligados nas preferências.
- **Segredos do Worker de jobs** (`wrangler secret put`; local: `apps/jobs/.dev.vars`): `RESEND_API_KEY`, `EMAIL_REMETENTE`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT` (o mesmo par do app). Variável `PAINEL_URL` se o domínio não for `https://imobiliary.com.br`. Em dev e preview, `AVISOS_SEM_CHAVE=falso` finge o envio de canal sem chave; em prod, sem chave, o e-mail tenta de novo e termina em falha.
- **Antes do primeiro envio real:** verificar o domínio do remetente no Resend e publicar SPF, DKIM e DMARC (começar com `p=quarantine` e relatórios em `rua`).
- **Registro:** uma linha em `notification` por evento, destinatário e canal (`status`, `tentativas`, `erro` com código curto, `enviado_em`). Quem produz usa um `id` de mensagem estável (ex.: `lead-<leadId>`) para que republicar não duplique.
- **Retentativas:** falha temporária volta à fila com 15 s, 30 s, 1 min… até 8 tentativas (cerca de 30 min). Falha definitiva vai ao Sentry (`AvisoNaoEntregue`). Falha de banco usa as reentregas da fila e a `-dlq`.
- **Prazo (RF-52):** o log `outcome: 'aviso'` traz `latenciaMs` desde o evento; o p95 abaixo de 60 s só se mede num ambiente publicado.

## WhatsApp pelo número da plataforma (E11-04, D22)

- **Antes de ligar (tarefa P5):** contratar o WhatsMiau, criar a instância com um número dedicado (nunca o de um corretor, nem o de suporte) e ler o QR Code.
- **Jobs:** `wrangler secret put WHATSMIAU_API_KEY` e a variável `WHATSMIAU_INSTANCE` (`WHATSMIAU_URL` só se não for `https://api.whatsmiau.dev/v2`).
- **App (webhook):** segredo `WHATSMIAU_WEBHOOK_SECRET` (gere com `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`) e a mesma `WHATSMIAU_INSTANCE`. Sem o segredo o webhook responde 503.
- **No WhatsMiau:** `POST /webhook/set/<instância>` com `url` = `https://<domínio>/api/webhooks/whatsmiau`, `headers` = `{ "x-webhook-secret": "<segredo>" }` e `events` = `connection.update` e `messages.update`.
- **Conferir na primeira conexão:** o formato da resposta do envio (id da mensagem) e dos dois eventos, que a documentação não mostra por completo; enviar um aviso de teste a um corretor com opt-in e medir o p95.
- **Limites:** 20 mensagens por minuto no número e 30 por hora por pessoa (`apps/jobs/src/notify/whatsapp.ts`). O excedente espera; e-mail e notificação saem na hora.
- **Sessão caída:** o webhook avisa os administradores por e-mail (no máximo um por hora); por 2 min a fila nem tenta o WhatsApp. Estado em `webhook_event` (`whatsmiau.conexao`), lido por `lerSessaoDoWhatsapp` (admin, E16-05). Confirmações de entrega ficam em `whatsmiau.entrega`. As linhas de `webhook_event` (inclusive `whatsapp.taxa`) ainda não têm expurgo (E18-04).
- **Plano B (desligado):** `CloudApiChannel` em `packages/shared/src/notify`. Ativar exige conta na Meta, número, modelo `utility` aprovado em pt_BR com três variáveis (título, frase, link) e trocar o canal em `apps/jobs/src/notify/ambiente.ts`.

## Segredo do `ip_hash` (E18-01)

`IP_HASH_SALT` (32 caracteres ou mais, aleatório, um por ambiente) é o sal do `hashIp` (`@imobiliary/shared/consent`). Gere com `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` e guarde como Wrangler secret (local: `.dev.vars`). Sem ele, a captura falha. Trocá-lo não apaga a prova, mas os hashes novos deixam de bater com os antigos (limite de taxa por IP).
# ADR 0004 — Banco de teste local

Data: 2026-12-02 · Estado: aceito (pedido da execução; o download do PostGIS foi autorizado pela pessoa responsável)

## Contexto

Com vários `pnpm verify` em paralelo, o Neon gratuito (compute pequeno) falhou com "Couldn't connect to compute node" e "out of shared memory", os testes oscilavam com a latência e o tráfego passou de 850 MB em 5 h, contra um teto mensal de 5 GB. Estourado o teto, a execução inteira para.

## Decisão

Os testes de integração preferem um PostgreSQL 17 + PostGIS da própria máquina. O `neondb` continua sendo o banco de desenvolvimento.

**Servidor dos testes**, nesta ordem: `TEST_DATABASE_URL` explícita (ambiente ou `.dev.vars`) → PostgreSQL local → `DATABASE_URL`. O `pnpm verify` resolve uma vez, mostra a origem e passa o mesmo endereço aos filhos como `TEST_DATABASE_URL` e `DATABASE_URL`.

**Servidor local** (`packages/db/src/testing/local.ts`):

| Item | Escolha |
|---|---|
| Binários | PostgreSQL 17.12 da EDB (o arquivo do backup) + pacote oficial do PostGIS 3.7.0, montados numa pasta própria em `pipeline/.cache/tools/` |
| Dados e log | `pipeline/.cache/postgres-teste/` (compartilhado entre worktrees) |
| Rede | só `127.0.0.1:45432`, com senha (SCRAM); sem serviço do Windows, sem Docker, sem janela |
| Senhas | geradas na máquina, em `~/.imobiliary/` (fora do repositório) |
| Ciclo | sobe sob demanda, uma preparação por vez entre worktrees, e fica ligado |

Nada é baixado sozinho. Sem os dois arquivos no cache, vale a `DATABASE_URL`. O da EDB vem de `pnpm db:pg-tools`; o do PostGIS uma pessoa baixa de <https://download.osgeo.org/postgis/windows/pg17/postgis-bundle-pg17-3.7.0x64.zip> para `pipeline/.cache/downloads/postgis-pg17/`. Os dois têm o SHA-256 conferido antes de extrair.

**O dono local imita o do Neon, sem ser superusuário:** `dono_local` tem `BYPASSRLS`, `CREATEDB`, `CREATEROLE` e herda `pg_read_all_data`, `pg_write_all_data`, `pg_monitor`, `pg_signal_backend` e `pg_maintain`, como o `neondb_owner` pelo `neon_superuser`. Sem eles, a restauração não grava em `spatial_ref_sys`. O PostGIS é marcado como extensão confiável para o dono criá-lo. O RLS é provado como antes, com logins dos papéis, que não herdam nada disso; `rls.test.ts` confere também que o dono não é superusuário.

## Diferenças para o Neon

- PostGIS 3.7.0 local, 3.5 no Neon.
- Não há pooler: a prova do PgBouncer em modo transação só vale contra o Neon.
- Sem TLS (laço local) e sem espera de disco (`fsync=off`): os dados são descartáveis.
- `max_connections=200` e `max_locks_per_transaction=256`.

Por isso `pnpm db:test:neon` roda a suíte de `packages/db` contra a `DATABASE_URL` do Neon. Rode ao mexer em pooler, papéis, extensões ou no backup.

## Uso

`pnpm db:local start|stop|status`. O `stop` recusa com testes conectados (`--force` insiste). Para recomeçar do zero: `stop`, apague `pipeline/.cache/postgres-teste/dados-pg17` e `start`. Ao ligar, bancos `imobiliary_test_*` que sobraram são apagados.

## Medições e vagas do verify

Máquina de 16 GB e 16 threads, com a pessoa usando o computador e outros agentes rodando. Nenhuma medição foi feita com a máquina ociosa.

| Medição | Banco | Tempo |
|---|---|---|
| `pnpm verify` sem cache, antes (base anterior da `main`, menos testes) | Neon | 171 s |
| `pnpm verify` sem cache, com outro verify ao mesmo tempo e até 0,1 GB livre | local | 580 s |
| Suíte de `packages/db`, 4 processos | local | 32 s |
| Suíte de `packages/db`, 2 processos, com dois verify de outros ao mesmo tempo | local | 81 s |
| Suíte de `packages/db`, 2 processos, minutos antes | Neon | 66 s |

O ganho comprovado é não gastar tráfego nem compute do Neon. Ganho de tempo não ficou provado: sob carga, o gargalo é a memória da máquina.

**O padrão continua em 1 vaga** (`VERIFY_SLOTS`). Com duas vagas ocupadas, a memória livre caiu a 0,1–0,4 GB e o verify ficou várias vezes mais lento. O servidor local pesa pouco (cerca de 20 MB parado e até 350 MB em uso); o consumo é dos processos do Node, de 2 a 6 GB. Reavalie com a máquina ociosa antes de subir.

## Consequências

- Linux e macOS não montam o servidor local: usam `TEST_DATABASE_URL` ou `DATABASE_URL`.
- Atualizar PostgreSQL ou PostGIS é trocar a versão e o SHA-256 em `pg-build.ts` ou `local.ts`.

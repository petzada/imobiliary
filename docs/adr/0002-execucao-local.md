# ADR 0002 — Execução local (sem CI/CD, sem deploy, sem Docker)

Data: 2026-12-02 · Estado: aceito (decisão da pessoa responsável, registrada em `docs/execucao/ORQUESTRADOR.md` e `PRE-VOO.md`)

## Contexto
O PRD prevê GitHub Actions, deploy de preview por PR e recursos publicados na Cloudflare. A implementação do MVP roda numa única máquina Windows 11, sem CI/CD, sem deploy e sem Docker.

## Decisão

| No PRD | Nesta execução |
|---|---|
| CI do GitHub Actions (E01-03) | Scripts na raiz: `pnpm verify` (lint + tipos + testes unitários e de integração + build) e `pnpm verify:full` (verify + Playwright + `lhci autorun` local + teste de performance do mapa). Hook `pre-push` do git rodando `pnpm verify`. Sem workflows. |
| Deploy de preview por PR | `wrangler dev` local (Miniflare simula R2, Queues e Hyperdrive). `wrangler deploy` nunca é executado. Onde o PRD pede "URL de preview", vale a prova local (teste ou captura). |
| Branch Neon por PR | Projeto Neon `imobiliary-dev` (id `bold-sky-14955544`, `aws-sa-east-1`, Postgres 17, plano gratuito, PostGIS 3.5). Uma branch Neon por épico (`epic-exx`) quando houver banco; branch por issue só se precisar de isolamento, apagada depois do merge. Os testes de integração criam um banco temporário por execução no servidor apontado por `DATABASE_URL` e o apagam ao final, para que agentes em paralelo não colidam. |
| Workflows do pipeline do mapa (E04) | Scripts em `pipeline/` rodando localmente: Java 21 (Planetiler, jar das releases oficiais), Python de `pipeline/.venv` (DuckDB, GDAL via rasterio, pyosmium) e `blender -b --python`. O disparo da expansão (E04-09) chama o script local atrás de uma interface trocável (`workflow_dispatch` fica para quando houver CI). |
| Serviços externos (Asaas, WhatsMiau, Resend, Anthropic, Turnstile, Cloudflare Images, Cloudflare for SaaS) | Interfaces do PRD com implementações falsas/locais e testes. Chaves reais só se já existirem em `.dev.vars`. Nenhuma conta criada, nenhum pagamento. |
| Testes com pessoas, laboratório de aparelhos, beta, P1–P7 | Substitutos automáticos (Playwright com emulação de celular e CPU 4× mais lenta, Lighthouse, traces, capturas). O que depende de gente vai para o relatório final. |
| Modelagem dos marcos (E06-07) | Scripts Python em `assets/3d/scripts/` com `blender -b`. O MCP do Blender não respondeu no pré-voo (addon desligado). |

## Segredos
Strings de conexão e chaves ficam só em `.dev.vars` (ignorado pelo git). O `.dev.vars` de referência fica na raiz do repositório principal; cada worktree copia o arquivo. O repositório é público.

## Consequências
- Não há prova em ambiente de borda real: cache de edge, Hyperdrive, Images e Cloudflare for SaaS são validados contra simulações. Precisam de nova verificação no primeiro deploy.
- Métricas de performance vêm de uma única máquina (Intel UHD Graphics, 16 GB) e de emulação; não substituem aparelhos físicos.
- Quando houver CI/CD, os scripts `verify` e do pipeline viram os passos dos workflows sem mudança de lógica.

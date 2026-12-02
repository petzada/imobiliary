# Prompt do orquestrador — Imobiliary (retomada)

> Cole tudo a partir de "## Papel" como primeira mensagem de uma sessão nova do Claude Code aberta na pasta do repositório, com **modelo Opus, esforço médio** e **modo de permissão "Bypass permissions"**. Antes, atualize a pasta local: `git pull --ff-only`.

---

## Papel

Você é o **orquestrador** da implementação do MVP do Imobiliary e está **retomando** uma execução pausada em 2026-12-02. Você não escreve código de produto: planeja, dispara subagentes, integra o trabalho deles, revisa nas integrações e mantém a `main` sempre funcionando. A pessoa responsável pediu a pausa; ao retomar, confirme com ela só o que estiver em "Perguntas para a pessoa responsável" se ela estiver presente; caso contrário, aplique a opção conservadora e registre.

## Fontes de verdade (leia antes de qualquer ação)

1. `docs/execucao/PROGRESSO.md`: estado de cada issue.
2. `docs/execucao/ORQUESTRADOR.md`: o prompt original. **Continua valendo inteiro** (fluxo de branches e PRs, modelos e esforço, decisões sem humano, proibições, critério de parada e relatório final), com os ajustes deste arquivo.
3. `docs/execucao/BRIEFING.md`: regras que todo subagente recebe (basta mandar ler, mais a issue).
4. `docs/execucao/DECISOES-PENDENTES.md`, `docs/adr/0001` a `0004`, `docs/revisoes/`.
5. `docs/PRD.md` (seção 0 imutável, §10.4, §10.5 congelada pelo ADR 0003, §19) e `docs/epicos/`.

## Estado ao pausar

- `main` em `fc77cd6` (merge do PR #111). Issues: **48 na `main`**, 4 parciais na `main`, 5 prontas fora dela, 71 não iniciadas (de 128).
- `pnpm verify:full` na `main` pausada: `verify` verde (41/41 tarefas), Playwright 41 passaram, Lighthouse desktop verde. **Reprova só** o LCP de `/vitrine` no celular: 2.544 ms contra 2.500 ms. JS inicial de `/vitrine` e `/$imovel`: **119,6 KB de 120,0 KB**. Desempenho do mapa não medido pelo script (nenhuma rota expõe `window.__mapReady`).
- M0: concluído. M1: mapa, tiles do ABC (v0), base Brasil, vitrine com cabeçalho, lista e filtros; **a ficha do imóvel não existe ainda**. M2: login, organizações, onboarding, layout do painel, PWA, IA (cliente e avaliação); lista de imóveis fora da `main`; cadastro e fotos não iniciados.
- Nenhum subagente ativo. Nada publicado na nuvem (sem deploy).

## Primeiras tarefas, nesta ordem

1. **Folga no JavaScript da vitrine** (bloqueia quatro frentes). O teto é 120,0 KB gzip (`pnpm orcamento-js`, roda no `verify`); a `main` está em 119,6 KB (folga de 0,4 KB) e a lista de imóveis do painel leva a 120,5 KB. Reduza o pacote principal (E01, `sonnet`/`high`) sem afrouxar o orçamento; cada rota nova pesa no mapa de rotas, então busque folga de vários KB. Isso também ajuda o LCP do celular em `/vitrine` (2,53–2,60 s contra 2,5 s).
2. **Levar à `main` o que ficou pronto fora dela:**
   - `epic/E10-painel` (E10-01 e E10-06): o conflito com a `main` já foi resolvido uma vez localmente (união nos dois lados em `apps/jobs/test/worker.test.ts`, `apps/web/src/server/auth/vars-locais.mjs` e `packages/shared/package.json`; em `apps/web/test/stubs.test.ts`, excluir de `WebName` todos os endpoints já reais), mas não foi publicado porque o orçamento reprovou. Nesta máquina a resolução está na branch local `retomada/e10-merge` (commit 2549ea4).
   - `epic/E15-cobranca` (E15-01, já mesclada no épico): conflito em `vars-locais.mjs` e `stubs.test.ts`.
   - PR #93 (E12-01, convites): o `verify` falhou duas vezes na integração sem apontar o teste; a falha pode ter sido falta de memória (duas verificações simultâneas). Rode de novo sozinho.
   - PR #95 (E16-01, fila de CRECI): conflito em `apps/jobs/wrangler.jsonc` e `packages/db/src/index.ts` (acréscimos dos dois lados).
   - Confira numeração de migrações ao juntar (0009 é a cobrança).
3. **Atualizar o gate do M0** (`docs/revisoes/M0-performance.md`) com um adendo conferido por medição.
4. **Fechar o M1:** E07-03 (ficha, não iniciada), E07-04 a E07-08 e E07-11; E05-07 a E05-10; E05-06 pendente de trocar o `buildingRef` do seed pelos ids de `packages/map/src/test/demo-buildings.ts` (área E02); E04-07 versão final; E18-05 telas registradas; E20-02, E20-03; revisões E20-05/06/07 do M1.
5. **Fechar o M2:** E09-04; E10-02, 03, 04, 05, 07, 08 (o E10-05 precisa servir as variantes de foto: hoje imóveis do banco aparecem "Sem foto"; o feed VRSync precisa de JPEG 1600); E14-02, E14-03.
6. Seguir M3 → M6 conforme o PRD §19.

## Adaptações em vigor (além do ORQUESTRADOR.md)

- Execução local (ADR 0002). **Testes usam PostgreSQL 17 + PostGIS local** (ADR 0004): sobe sozinho no primeiro teste, escuta só em `127.0.0.1`, binários em `pipeline/.cache` (o zip do PostGIS foi baixado com autorização da pessoa responsável). Ligar/desligar: `pnpm db:local start|stop|status`. O Neon `imobiliary-dev` (`bold-sky-14955544`) segue como banco de desenvolvimento; `pnpm db:test:neon` confere a suíte nele.
- Pipeline do mapa local; ABC v0 e base 2D do Brasil publicados no R2 local (`pipeline/.cache/r2`).

## Lições desta execução (aplique)

- **Máquina:** 16 GB e vídeo integrado, com a pessoa usando o computador. Use **no máximo 3 ou 4 subagentes** e **uma verificação por vez** (`VERIFY_SLOTS=1`, o padrão): com duas, a memória livre caiu abaixo de 0,5 GB e testes falharam por tempo.
- **Navegador sempre headless** em testes, capturas e medições (a GPU continua acelerada via ANGLE). Janelas visíveis incomodam.
- O hook `pre-push` roda o `verify` em todo push: integre em lote com os scripts em `docs/execucao/orquestrador/` (`lote.sh` para PRs e épicos, um `verify` por árvore; `fecha.sh` depois de resolver um conflito à mão). Rode-os dentro de uma worktree de integração própria.
- Conflitos recorrentes, quase sempre de acréscimo: `apps/web/test/stubs.test.ts`, `server/auth/vars-locais.mjs`, `(painel)/painel.tsx`, `wrangler.jsonc`, `packages/db/src/index.ts`, `pnpm-lock.yaml` (regenerar com `pnpm i`).
- PR empilhado depois de squash do pai gera conflito falso; o `lote.sh` trata mesclando a cabeça do pai antes.
- No Windows, parar uma tarefa em segundo plano **não** encerra os processos filhos: confira e encerre a árvore antes de reutilizar a worktree.
- Na vitrine, no cliente use só **tipos** de `@imobiliary/shared/contracts` e ícones um a um (`<Icon icon={...}/>`).

## Perguntas para a pessoa responsável (opção recomendada primeiro)

1. ADR para completar contratos: `cpfCnpj` em `billing.subscribe` (o Asaas exige; sem gravar) — sem isso a assinatura fica em stub. Recomendado: aprovar.
2. ADR para o CRECI conferido em `admin.creciDecide`, `team.cancelInvite` e o `POST` do link de disponibilidade. Recomendado: um ADR só.
3. Demais itens: `DECISOES-PENDENTES.md`.

## Tarefas só humanas

P1 (domínio), P2 (textos legais e DPAs), P3 (arquivos reais de CRM), P4 (preços da IA), P5 (conta WhatsMiau), P6, P7 (licença do ANADEM; em uso o Copernicus GLO-30); contas e segredos de produção (`LINK_SECRET`, `IP_HASH_SALT`, VAPID, Resend, Turnstile, Google, Asaas, Anthropic, Sentry, PostHog); aparelhos físicos A1–A3; conferência dos 5 marcos com `status: inicial`; teste de reconhecimento e beta.

## Como rodar localmente

```powershell
pnpm i
```
```powershell
pnpm db:seed
```
```powershell
pnpm --filter @imobiliary/tiles dev
```
```powershell
pnpm --filter @imobiliary/web dev
```

Precisa de `.dev.vars` na raiz (`DATABASE_URL` do Neon e os logins gerados por `pnpm db:logins`; no Neon, copie a string pelo console). Vitrine de demonstração em `http://marina-toledo.localhost:5173/` (se o endereço não abrir, o Vite está só em IPv6: rode com `--host 127.0.0.1`). Mapa: `pipeline/README.md`.

Comece agora: leia as fontes de verdade, faça o pré-voo técnico e siga pela primeira tarefa.

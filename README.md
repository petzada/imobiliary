# Imobiliary

Portfólio para corretores e imobiliárias: o visitante navega num mapa 3D, clica no imóvel e vê fotos, ficha técnica e entorno. O corretor cadastra imóveis marcando o ponto no mapa.

- PRD (requisitos, fluxos, stack, infraestrutura, mapa e performance): [docs/PRD.md](docs/PRD.md)
- Plano de execução: PRD §19 + épicos e issues em [docs/epicos/](docs/epicos/) (um arquivo por épico, pensado para agentes de código em paralelo)
- Execução local, sem CI/CD, deploy nem Docker: [docs/adr/0002-execucao-local.md](docs/adr/0002-execucao-local.md)
- Brief e decisões de design: [DESIGN.md](DESIGN.md)
- Guia de estilo de referência (Samara): [STYLE-REFERENCE.md](STYLE-REFERENCE.md)

## Desenvolvimento

Requisitos: Node 24 ou superior e pnpm 12 (a versão exata está em `packageManager`). Funciona no Windows (PowerShell e Git Bash).

```sh
pnpm i
pnpm verify
```

Os testes de integração precisam de `DATABASE_URL` (PostgreSQL com PostGIS) no ambiente ou em `.dev.vars` (raiz da worktree; senão, a do repositório principal); sem ela o `pnpm verify` falha antes de começar. Detalhes em [docs/db.md](docs/db.md).

| Comando | O que faz |
|---|---|
| `pnpm verify` | Lint, tipos, testes unitários e de integração, build de tudo e checagens legais. Tem de estar verde antes de qualquer PR |
| `pnpm verify:full` | `verify` + Playwright + Lighthouse CI + performance do mapa, contra o app servido localmente |
| `pnpm e2e` | Só o build do app e o Playwright (`pnpm e2e -- --project=celular e2e/e01` filtra) |
| `pnpm --filter @imobiliary/tests legal` / `lighthouse` / `mapa` | Só as checagens legais no DOM, o Lighthouse ou o mapa, depois de um build |
| `pnpm db:migrate` / `pnpm db:rollback` | Aplica as migrações pendentes / desfaz a última |
| `pnpm lint` | ESLint e checagem do Prettier |
| `pnpm typecheck` | TypeScript em todos os workspaces |
| `pnpm test` | Vitest |
| `pnpm build` | Build dos apps |
| `pnpm format` | Formata com o Prettier (Markdown, `docs/` e `prototype/` ficam de fora) |
| `pnpm turbo test --filter=@imobiliary/db` | Uma tarefa em um só workspace |

## Verificação local

Não há CI/CD ([ADR 0002](docs/adr/0002-execucao-local.md)): o que vale é o que roda aqui.

**Hook `pre-push`.** O `pnpm i` grava o hook em `.git/hooks/pre-push` do repositório, usado por todas as worktrees, e todo push com commits passa pelo `pnpm verify` da worktree que envia (branch sem `scripts/pre-push.mjs` envia com um aviso). Hooks de outra origem não são trocados, e com `core.hooksPath` apontando para outro lugar o git ignora essa pasta: o install avisa; remova o valor no repositório principal (`git config --unset core.hooksPath`) e rode `pnpm run prepare`. Use `pnpm run prepare` também se o `pnpm i` responder `Already up to date` e o hook faltar. Quem automatiza o push precisa dar tempo ao comando (10 min).

**Uma execução por vez na máquina.** `verify` e `verify:full` de qualquer worktree entram numa fila (a trava some se o processo morrer). Ajustes: `VERIFY_SLOTS` (padrão 1), `VERIFY_WAIT_MINUTES` (60; estourado, falha) e `VITEST_MAX_WORKERS` (4 por pacote). O Turborepo roda 2 tarefas por vez. Não há repetição de teste que falha.

**Prazos dos testes.** `vitest.shared.ts` dá 30 s por teste e por hook. O Vitest não procura configuração nas pastas de cima: pacote novo cria `vitest.config.mjs` com `export { default } from '../../vitest.shared.ts';` (ou usa `mergeConfig` sobre essa base), e um teste da raiz cobra.

O `verify` também precisa do Chromium do Playwright (comando abaixo), para as checagens legais.

**`verify:full`** cria um banco temporário migrado (apagado ao final), sobe o app construído com `wrangler dev` numa porta livre e roda:

- Playwright em desktop e celular (CPU 4x mais lenta). Precisa do Chromium: `pnpm --filter @imobiliary/tests exec playwright install chromium`.
- `lhci autorun`, desktop e celular, 3 execuções, com os orçamentos da §9.7 (`tests/lighthouse/orcamentos.mjs`): LCP, CLS, TBT (substituto do INP), JS inicial e dados transferidos.
- Mapa: o laboratório (`tests/lab`) mede as rotas que expõem `window.__mapReady`. Enquanto nenhuma expõe, o resumo diz `não medido`, que não é aprovação.

Relatórios em `tests/resultados/` (fora do git).

Para um épico acrescentar verificações, basta criar arquivos:

| Arquivo | Roda em |
|---|---|
| `tests/e2e/<exx>/*.spec.ts` (importe `test` e `expect` de `../fixtures`) | `verify:full`, desktop e celular |
| `tests/visual/**/*.spec.ts` (teste visual do mapa, E20-02) | `verify:full`, WebGL por software |
| `tests/legal/*.test.ts` (checagens legais, E18-05) | `verify` |
| `tests/legal/rotas/<exx>.json` (telas conferidas pelas regras legais, abaixo) | `verify` e `verify:full` |
| `tests/rotas/<exx>.json`: `[{ "caminho": "/x", "tipo": "site\|vitrine\|ficha\|painel", "mapa": true }]` | Lighthouse e mapa (`mapa: true` torna a marca obrigatória) |
| `tests/seed/*.mjs` (`export default async (databaseUrl) => {}`) | prepara o banco temporário do `verify:full` |

Tempos na máquina de referência (i7-13620H, 16 GB, Windows 11), sem cache do Turborepo e sem fila, com outros processos rodando:

| Comando | Tempo |
|---|---|
| `pnpm verify` | 1 min 10 s a 1 min 40 s |
| `pnpm verify:full` | cerca de 7 min (Lighthouse: 4 a 5 min; Playwright: 15 a 40 s) |

## Checagens legais

Regras em `@imobiliary/shared/legal` (PRD §16): CRECI visível, F/J e com pelo menos 25% do tamanho do nome (piso de 10 px); publicação bloqueada sem CRECI validado (`bloqueiosPorCreci`, que o E10 e o servidor chamam); distância sempre com "linha reta"; vendido e alugado com selo, sem preço e sem contato; atribuições OpenStreetMap, Overture e ANADEM/Copernicus no mapa. O texto gerado por IA entra com o E14-02.

**Registrar uma tela** (E07, E08): crie `tests/legal/rotas/<exx>.json`. O `verify` sobe o app construído e abre cada tela em 1440, 1024, 768 e 375 px; sem nenhum registro, avisa `SEM ALVO`. Uma vitrine ou ficha em `tests/rotas` sem registro legal reprova assim que deixa de ser provisória.

```json
[
  {
    "tipo": "ficha",
    "org": "marina-toledo",
    "caminho": "/slug-do-imovel-CODIGO",
    "mapa": true,
    "cabecalho": [{ "nome": "Marina Toledo Imóveis (Exemplo)", "creci": "CRECI-SP 000000-F" }],
    "ficha": {
      "status": "publicado",
      "distancias": true,
      "identificacoes": [{ "nome": "Marina Toledo", "creci": "CRECI-SP 000000-F" }]
    }
  }
]
```

Na vitrine, `cabecalho` é obrigatório e `mapa` vale `true`. Na ficha, `ficha` é obrigatória (com o CRECI-J em `identificacoes` quando houver imobiliária). Estado que só abre com cliques: no spec do Playwright, `checarTela(page, esperado)` de `tests/legal/dom.ts`.

**Marcação das telas** (exemplo completo em [tests/legal/fixtures/ficha.html](tests/legal/fixtures/ficha.html)):

| Atributo | Onde |
|---|---|
| `data-legal="cabecalho"` | cabeçalho da vitrine |
| `data-legal="ficha"` ou `"anuncio"` (card), com `data-status` | `publicado`, `reservado`, `vendido` ou `alugado` |
| `data-legal="distancia"` | une número e "linha reta" quando ficam em linhas ou colunas separadas |
| `data-legal="texto-livre"` | título e descrição do corretor: só a afirmação de proximidade ("a 300 m do…") exige o rótulo |
| `data-medida="altitude\|escala\|raio\|dimensao"` | comprimento que não é distância até um lugar (a escala do MapLibre já é reconhecida) |
| `data-legal="contato"` / `"preco"` | controle de contato ou preço que o texto e o link não revelam |
| `data-legal="nome"` com `alt` | logotipo usado no lugar do nome: a altura dele é o tamanho do nome |

## Workers locais

R2, filas e Hyperdrive são simulados pelo Miniflare: nada é criado na Cloudflare. Se houver `DATABASE_URL` no ambiente ou no `.dev.vars` da raiz, o Hyperdrive local aponta para ele; sem banco, o app sobe do mesmo jeito. Para trocar a porta, acrescente `--port 8801`.

| Comando | O que sobe |
|---|---|
| `pnpm --filter @imobiliary/web dev` | App com recarga (Vite no workerd) |
| `pnpm --filter @imobiliary/web preview` | Build e `wrangler dev` do app |
| `pnpm --filter @imobiliary/jobs dev` | `wrangler dev` das filas; dispare um cron em `/cdn-cgi/local/scheduled?cron=0+6+*+*+*` |

**Vitrine local.** Sem banco, abra a demonstração em `http://marina-toledo.localhost:<porta>/` (no domínio raiz, `/vitrine` mostra a mesma demonstração enquanto `STUBS=demo`). O mapa só aparece com o Worker de tiles no ar (`pnpm --filter @imobiliary/tiles dev`, porta 8788); sem ele a vitrine mostra a lista e o aviso "Mapa indisponível no momento". Outra origem de tiles: `VITE_TILES_URL` no build. O sprite de pins é gerado em `apps/web/public/sprites` pelo `dev` e pelo `build`.

No `apps/web`, cada grupo de rotas (`(site)`, `(vitrine)`, `(painel)`, `(admin)`) tem seu layout em `route.tsx`; rota nova é só um arquivo na pasta do épico. `routeTree.gen.ts` e `worker-configuration.d.ts` são gerados pelo `pnpm turbo` (lint, tipos, teste e build) e não vão para o git. Em `apps/jobs`, o épico dono preenche o consumidor em `src/<domínio>`.

## Observabilidade

Erros vão ao Sentry e eventos de página ao PostHog, sempre a partir dos Workers: o navegador só fala com o próprio site, sem cookie nas vitrines (D28). Sem chave, tudo fica no console estruturado (Workers Logs). Em dev, as variáveis vão em `apps/web/.dev.vars` e `apps/jobs/.dev.vars`; em produção, `wrangler secret put`.

| Variável | Para quê |
|---|---|
| `SENTRY_DSN` | Liga o envio ao Sentry (app e jobs). Opcionais: `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE` |
| `POSTHOG_KEY` | Liga o envio ao PostHog. `POSTHOG_HOST` muda a região (padrão: `https://us.i.posthog.com`) |
| `ERRO_FORCADO=on` | Faz `/api/erro-forcado` lançar um erro, para conferir o Sentry. Deixe desligada |

No servidor, escreva logs com `log` de `@imobiliary/observability`, que remove e-mail, telefone, coordenada e string de conexão. Não detecta nome de pessoa: não ponha dado pessoal em mensagem de erro. Prova no navegador: `pnpm e2e e2e/e01`.

## Estrutura

| Caminho | Conteúdo | Épico |
|---|---|---|
| `apps/web` | TanStack Start: vitrine, painel e admin | E01 e donos por pasta (PRD §10.4) |
| `apps/tiles` | Worker de PMTiles | E01 |
| `apps/jobs` | Consumidores de filas e cron | E01 e donos por domínio |
| `packages/db` | Esquema Drizzle, migrações e políticas RLS | E02 |
| `packages/shared` | Schemas Zod, tipos e formatação pt-BR; contratos em `src/contracts` | E02 |
| `packages/map` | Estilo MapLibre, camada three.js e utilitários geo | E05, E06 |
| `packages/observability` | Log sem dados pessoais, Sentry e PostHog (só servidor) | E01 |
| `packages/ui` | Componentes e tokens | E03 |
| `pipeline/` | Scripts do mapa | E04 |
| `assets/3d/` | Fontes `.blend` e GLB exportados | E06 |
| `tests/` | Ponta a ponta e teste visual do mapa | E20 |
| `docs/` | PRD, épicos, decisões (ADR) e revisões | |
| `prototype/` | Protótipo clicável (referência, congelado) | |

Os donos de cada pasta estão em [.github/CODEOWNERS](.github/CODEOWNERS).

## Padrões

- Pacotes se chamam `@imobiliary/<pasta>` e declaram `lint`, `typecheck` e `test` (apps também `build`); um teste na raiz cobra isso.
- TypeScript estrito a partir de `tsconfig.base.json`; ESLint em `eslint.config.mjs`; ambos valem para o monorepo inteiro.
- `packages/*` são consumidos direto do código-fonte (sem build). Dependência interna: `"@imobiliary/shared": "workspace:*"`.
- `pnpm add` grava versões exatas. Conflito em `pnpm-lock.yaml`: aceite um dos lados e rode `pnpm i`.
- Dependência com script de instalação precisa entrar em `allowBuilds` (`pnpm-workspace.yaml`).
- Fim de linha LF (`.gitattributes`). Segredos só em `.dev.vars` e `.env*`, nunca versionados.
- Branches, PRs e definição de pronto: PRD §19.6 e §19.7.

## Protótipo

`prototype/` guarda o protótipo clicável de Santo André (Grande ABC): `index.html` (HTML, CSS e JS; three.js 0.160 via CDN), `data/santo-andre.json` (relevo, ruas, prédios, áreas verdes, rios, pontos de interesse e bairros) e `fotos/`.

O `index.html` é escrito sem `<!doctype>`/`<head>`/`<body>`. Sirva a pasta por HTTP, porque o JSON é carregado com `fetch`:

```sh
python -m http.server 8765 --directory prototype
```

Depois abra http://127.0.0.1:8765/ no navegador.

## Fontes de dados do protótipo

- Ruas, edificações, praças e bairros: © OpenStreetMap contributors (ODbL), extraídos via Overpass API em 2026-12-02.
- Relevo: SRTM/NASA, via AWS Terrain Tiles (Terrarium, zoom 14).
- Fotos: Unsplash.
- Imóveis, preços e corretora são fictícios.

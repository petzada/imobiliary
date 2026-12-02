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

Os testes de integração precisam de `DATABASE_URL` (PostgreSQL com PostGIS) no ambiente ou em `.dev.vars` na raiz; sem ela o `pnpm verify` falha. Detalhes em [docs/db.md](docs/db.md).

| Comando | O que faz |
|---|---|
| `pnpm verify` | Lint, tipos, testes e build de tudo. Tem de estar verde antes de qualquer PR |
| `pnpm db:migrate` / `pnpm db:rollback` | Aplica as migrações pendentes / desfaz a última |
| `pnpm lint` | ESLint e checagem do Prettier |
| `pnpm typecheck` | TypeScript em todos os workspaces |
| `pnpm test` | Vitest |
| `pnpm build` | Build dos apps |
| `pnpm format` | Formata com o Prettier (Markdown, `docs/` e `prototype/` ficam de fora) |
| `pnpm turbo test --filter=@imobiliary/db` | Uma tarefa em um só workspace |

## Workers locais

R2, filas e Hyperdrive são simulados pelo Miniflare: nada é criado na Cloudflare. Se houver `DATABASE_URL` no ambiente ou no `.dev.vars` da raiz, o Hyperdrive local aponta para ele; sem banco, o app sobe do mesmo jeito. Para trocar a porta, acrescente `--port 8801`.

| Comando | O que sobe |
|---|---|
| `pnpm --filter @imobiliary/web dev` | App com recarga (Vite no workerd) |
| `pnpm --filter @imobiliary/web preview` | Build e `wrangler dev` do app |
| `pnpm --filter @imobiliary/jobs dev` | `wrangler dev` das filas; dispare um cron em `/cdn-cgi/local/scheduled?cron=0+6+*+*+*` |

No `apps/web`, cada grupo de rotas (`(site)`, `(vitrine)`, `(painel)`, `(admin)`) tem seu layout em `route.tsx`; rota nova é só um arquivo na pasta do épico. `routeTree.gen.ts` e `worker-configuration.d.ts` são gerados pelo `pnpm turbo` (lint, tipos, teste e build) e não vão para o git. Em `apps/jobs`, o épico dono preenche o consumidor em `src/<domínio>`.

## Estrutura

| Caminho | Conteúdo | Épico |
|---|---|---|
| `apps/web` | TanStack Start: vitrine, painel e admin | E01 e donos por pasta (PRD §10.4) |
| `apps/tiles` | Worker de PMTiles | E01 |
| `apps/jobs` | Consumidores de filas e cron | E01 e donos por domínio |
| `packages/db` | Esquema Drizzle, migrações e políticas RLS | E02 |
| `packages/shared` | Schemas Zod, tipos e formatação pt-BR; contratos em `src/contracts` | E02 |
| `packages/map` | Estilo MapLibre, camada three.js e utilitários geo | E05, E06 |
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

# E01 — Fundação do repositório, deploy e observabilidade

Milestone: **M0** (E01-07 no M4) · Trilha: **E (Plataforma)** · Área de código: raiz do monorepo, `apps/web` (esqueleto), `apps/tiles`, `.github/`
Referências no PRD: §10 (arquitetura), §12.1 (ambientes), D5, D7, RNF-50, RNF-70

**Objetivo:** dar a todos os agentes um repositório que compila, testa e publica em preview desde o primeiro dia, para que as trilhas trabalhem em paralelo sem pisar umas nas outras.
**Escopo:** monorepo, app TanStack Start no Workers com grupos de rotas vazios, Worker de tiles, CI com preview por PR, resolução de organização pelo domínio, observabilidade base.
**Entrega esperada:** um PR qualquer gera deploy de preview com URL própria, banco Neon em branch própria e checagens verdes; `*.imobiliary.com.br` resolve a organização de teste.
**Não fazer:** nenhuma tela de produto, nenhum componente visual (E03), nenhuma tabela além da de organização usada no teste de tenant (E02).

---

### E01-01 Monorepo e padrões de código
- **Objetivo:** estrutura do §10.4 pronta e padronizada.
- **Escopo:** pnpm workspaces + Turborepo; TypeScript estrito; ESLint + Prettier; Vitest; pastas `apps/web`, `apps/tiles`, `apps/jobs`, `packages/{db,map,ui,shared}`, `pipeline/`, `assets/3d/`; `CODEOWNERS` por área (§19.6).
- **Entrega esperada:** `pnpm i && pnpm turbo lint typecheck test` passa do zero; README de desenvolvimento.
- **Não fazer:** escolher bibliotecas de domínio (mapa, UI); configurar deploy.
- **Depende de:** — · **RF/RNF:** RNF-51 (base) · **Tamanho:** S

### E01-02 App TanStack Start no Cloudflare Workers
- **Objetivo:** app SSR rodando no edge com os grupos de rotas de cada trilha.
- **Escopo:** TanStack Start + `@cloudflare/vite-plugin` (antes do plugin do Start); `wrangler.jsonc` com ambientes `dev`, `preview`, `prod`; grupos `src/routes/(site)`, `(vitrine)`, `(painel)`, `(admin)`, `api/`; bindings R2, Queues, Hyperdrive (cache de consultas desligado, §11.3) declarados; esqueleto de `apps/jobs` com todas as filas do §10.5.5 e cron; página "ok" em cada grupo.
- **Entrega esperada:** `wrangler dev` sobe local; deploy de preview responde SSR em cada grupo.
- **Não fazer:** autenticação, layout visual, conteúdo.
- **Depende de:** E01-01 · **RF/RNF:** D7 · **Tamanho:** M

### E01-03 CI/CD com preview por pull request
- **Objetivo:** cada PR de agente é verificável isoladamente.
- **Escopo:** GitHub Actions: lint, tipos, testes; cria branch Neon por PR e roda migrações (E02-01 quando existir); deploy do Worker de preview; comenta a URL no PR; produção só por merge na `main`; segredos via Wrangler/GitHub.
- **Entrega esperada:** PR de exemplo com URL de preview funcionando e branch Neon apagada ao fechar o PR.
- **Não fazer:** testes ponta a ponta (E20-01), budgets de performance (E20-05).
- **Depende de:** E01-02 · **RF/RNF:** RNF-12 · **Tamanho:** M

### E01-04 Observabilidade base
- **Objetivo:** erros e uso visíveis desde o primeiro deploy, sem dados pessoais.
- **Escopo:** Sentry (web e Workers) com `org_id` como tag; PostHog sem cookies nas rotas públicas e identificado no painel (D28); Workers Logs; utilitário de log que remove e-mail/telefone.
- **Entrega esperada:** erro forçado aparece no Sentry com tag; evento de página aparece no PostHog sem cookie no navegador do visitante.
- **Não fazer:** dashboards de negócio; Web Vitals (E20-03).
- **Depende de:** E01-02 · **RF/RNF:** RNF-50, RNF-72 · **Tamanho:** S

### E01-05 Worker de tiles (PMTiles)
- **Objetivo:** servir os arquivos do mapa do R2 com cache no edge.
- **Escopo:** `apps/tiles` em `tiles.imobiliary.com.br`: leitura por HTTP range de PMTiles no R2 (padrão Protomaps), resposta de tiles `z/x/y`, TileJSON e `coverage.json`, cache imutável por versão no nome do arquivo, CORS `*` sem credenciais (dados públicos; evita acoplar a domínios de clientes), compressão.
- **Entrega esperada:** tile de teste servido com `cache-control: immutable` e acerto de cache na segunda requisição; domínio de tiles separado da zona principal (purge isolado).
- **Não fazer:** gerar tiles (E04).
- **Depende de:** E01-01 · **RF/RNF:** RNF-02 · **Tamanho:** S

### E01-06 Resolução de organização pelo domínio
- **Objetivo:** toda requisição sabe de qual organização é.
- **Escopo:** middleware lê `Host`; subdomínio `{slug}.imobiliary.com.br` (rota wildcard) ou domínio próprio (tabela `domain`); contexto `org` disponível para rotas e server functions; chave de cache inclui o host; host desconhecido → página 404 do produto.
- **Entrega esperada:** dois subdomínios de teste retornam organizações diferentes; teste automatizado do middleware.
- **Não fazer:** criação de domínio próprio no Cloudflare for SaaS (E17).
- **Depende de:** E01-02, E02-01 · **RF/RNF:** RF-01 · **Tamanho:** S

### E01-07 Disponibilidade e alertas (milestone M4)
- **Objetivo:** saber antes do cliente quando algo cai (meta de 99,9%, RNF-10).
- **Escopo:** checagens sintéticas a cada minuto (vitrine de demonstração, ficha, tile, API de lead, webhook Asaas) a partir de São Paulo; alertas por e-mail e WhatsApp de suporte; página de status simples; cálculo mensal de disponibilidade.
- **Entrega esperada:** queda simulada gera alerta em < 3 min; relatório mensal de disponibilidade.
- **Não fazer:** plantão 24 h (fora da operação do MVP).
- **Depende de:** E01-04 · **RF/RNF:** RNF-10 · **Tamanho:** S

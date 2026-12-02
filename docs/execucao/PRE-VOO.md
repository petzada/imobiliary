# Pré-voo da execução autônoma

Verificado em 2026-12-02 nesta máquina (Windows 11). O orquestrador lê este arquivo no início.

## Ferramentas

| Ferramenta | Situação | Uso |
|---|---|---|
| Node 26, pnpm 12, npm 11 | ok | Monorepo |
| git 2.52 + GitHub CLI (`gh`, conta autenticada) | ok | Branches, PRs, merges, criação do repositório |
| Wrangler 4.165 (autenticado) e `cf` CLI 0.15 | ok | `wrangler dev` local (Miniflare). Deploy bloqueado nas permissões |
| Java 21 | ok | Planetiler (pipeline do mapa) |
| Python do pipeline: `pipeline/.venv` (Python 3.12 via uv) com DuckDB 2.0, GDAL 3.12 (rasterio), pyosmium, shapely, pyproj | ok | Overture, relevo, OSM |
| Blender 5.3 (modo `blender -b` testado) | ok | Marcos 3D por script |
| Addon MCP do Blender | atualizado; só responde com o Blender aberto e o servidor do addon ligado | Opcional |
| Playwright 1.63 | ok | Testes ponta a ponta e capturas |
| PostgreSQL local (`psql`) | **ausente** | Substituído pelo Neon (abaixo) |
| k6, sentry-cli | ausentes | Teste de carga usa alternativa via npm; Sentry via MCP |

## Conexões (MCP)

| Serviço | Situação |
|---|---|
| Cloudflare (plugin + Developer Platform) | conectado |
| Sentry | conectado |
| Blender | conectado (depende do Blender aberto) |
| Neon | **conectar antes de dormir** (cartão "Neon" na conversa) ou `npx neonctl auth` no terminal |

## Decisões da pessoa responsável para esta execução

- **E-mail dos commits:** manter o e-mail atual do `git config` no repositório público (decidido em 2026-12-02).
- **Repositório:** público no GitHub, criado pelo orquestrador.
- **Sem CI/CD e sem Docker:** só validação local (ver adaptações no ORQUESTRADOR.md).

## Permissões

`.claude/settings.local.json` (não versionado): modo `bypassPermissions`, MCPs liberados, continuação automática ao atingir limite de uso, sem linhas de atribuição em commits/PRs, e 34 bloqueios (force push, exclusões de repositório/recursos, deploys, publicação de pacotes, `rm -rf` em raízes, exclusões via MCP da Cloudflare).

## Antes de dormir (checklist humano)

1. Conectar o Neon (cartão na conversa) ou rodar `npx neonctl auth`. Sem isso o orquestrador tenta uma alternativa local e registra a limitação.
2. Juntar a branch `docs/orquestrador` na `main` (traz este arquivo e o prompt).
3. Abrir uma sessão nova do Claude Code nesta pasta com **Opus, esforço médio** e permissão **Bypass permissions**.
4. Colar o conteúdo de `docs/execucao/ORQUESTRADOR.md` a partir de "## Papel".
5. Deixar o computador na tomada, com a tampa aberta (ou suspensão desativada).

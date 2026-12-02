# Worker de tiles (PMTiles)

Serve os arquivos do mapa guardados no R2, com cache no edge (PRD §9.2, §10.5.1, RNF-02). Em produção: `tiles.imobiliary.com.br`. Aqui tudo é local (`wrangler dev` + R2 simulado), conforme a [ADR 0002](../../docs/adr/0002-execucao-local.md).

## Subir o servidor

```sh
pnpm --filter @imobiliary/tiles dev
```

Responde em http://127.0.0.1:8788 (outra porta: `--port 8790` ou a variável `TILES_PORT`).

## Publicar arquivos no R2 local

```sh
pnpm --filter @imobiliary/tiles r2:put caminho/3547809-base.2026-12.pmtiles caminho/coverage.json
```

- Aceita `<nome>.pmtiles` e `coverage.json`; o nome do arquivo vira a chave no R2. Caminhos relativos partem da pasta onde o comando foi chamado.
- O `coverage.json` é sempre enviado por último.
- Arquivo com versão no nome não é sobrescrito sem `--substituir`.
- Arquivos acima de 300 MB funcionam (envio em partes).
- Funciona com o servidor ligado ou desligado.

## Onde os dados ficam

Os dois comandos usam a mesma pasta, escolhida nesta ordem:

1. `--persist-to <pasta>`
2. `$PIPELINE_CACHE/r2`
3. `pipeline/.cache/r2` do checkout principal (compartilhada entre worktrees)

## Rotas

| Rota | Resposta | `cache-control` |
|---|---|---|
| `/{arquivo}/{z}/{x}/{y}[.ext]` | Tile; `204` se não há dado no ponto | pela versão |
| `/{arquivo}.json` | TileJSON | pela versão |
| `/{arquivo}.pmtiles` | Arquivo cru, com HTTP range (`pmtiles://`) | pela versão |
| `/coverage.json` | Manifesto de cobertura | `public, max-age=60` |

`{arquivo}` é o nome sem `.pmtiles`.

- **Com versão** (termina em `.AAAA-MM`, `.AAAA-MM-DD` ou `.vN`, com sufixo opcional como `-b`): `public, max-age=31536000, immutable`.
- **Sem versão:** `public, max-age=300`.
- Erros saem com `no-store`.
- CORS `*` sem credenciais. Vetor e JSON saem comprimidos (gzip ou brotli).
- O cabeçalho `x-cache` diz `HIT` ou `MISS`. O arquivo inteiro (sem `Range`) e trechos acima de 8 MB não são guardados no cache.

No cliente:

```js
{ type: 'vector', url: 'http://127.0.0.1:8788/3547809-base.2026-12.json' }
{ type: 'vector', url: 'pmtiles://http://127.0.0.1:8788/3547809-base.2026-12.pmtiles' }
```

## Cache local

O cache também persiste na pasta de dados. Depois de publicar, o `coverage.json` antigo pode aparecer por até 60 s. Depois de um `--substituir`, apague `<pasta>/v3/cache` com o servidor desligado (ou publique com outra versão).

## Testes

`pnpm --filter @imobiliary/tiles test` gera um PMTiles pequeno, sobe o `dev` numa pasta temporária, publica com o `r2:put` e confere as respostas.

## Produção

O `wrangler.jsonc` tem os ambientes dev (topo), `preview` e `prod`. O `prod` é um Worker com hostname e bucket próprios, para o purge dos tiles ser separado do app (purge por hostname `tiles.imobiliary.com.br`). Nada é publicado nesta fase; no primeiro deploy, conferir o cache e a compressão no edge real.

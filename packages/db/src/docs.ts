/// <reference types="node" />
// Gera `docs/db.md` a partir do esquema Drizzle (`pnpm db:docs`). Um teste cobra que o
// arquivo esteja em dia.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { is } from 'drizzle-orm';
import { getTableConfig, isPgEnum, PgTable } from 'drizzle-orm/pg-core';
import * as auth from './schema/auth';
import * as enums from './schema/enums';
import * as geo from './schema/geo';
import * as leads from './schema/leads';
import * as listings from './schema/listings';
import * as operations from './schema/operations';

export const DOCS_PATH = resolve(import.meta.dirname, '../../../docs/db.md');

const groups: [string, Record<string, unknown>][] = [
  ['Contas e organizações (Better Auth)', auth],
  ['Imóveis', listings],
  ['Geografia e caches (globais)', geo],
  ['Leads, visitas e denúncias', leads],
  ['Operação, cobrança e LGPD', operations],
];

const INTRO = `# Banco de dados

<!-- Gerado por \`pnpm db:docs\` (packages/db/src/docs.ts). Não edite à mão. -->

Neon PostgreSQL 17 + PostGIS (D6). Esquema em \`packages/db/src/schema\`, SQL em \`packages/db/migrations\`.

## Comandos

| Comando | O que faz |
|---|---|
| \`pnpm db:migrate\` | Aplica as migrações pendentes no banco da \`DATABASE_URL\` |
| \`pnpm db:rollback\` | Desfaz a última (\`--steps=N\` ou \`--all\`) |
| \`pnpm db:generate --name <nome>\` | Gera a migração a partir do esquema Drizzle |
| \`pnpm db:logins [--rotate]\` | Gera os logins dos papéis e grava as strings no \`.dev.vars\` |
| \`pnpm db:seed\` | Recria os dados de demonstração (abaixo) |
| \`pnpm db:load-geo <arquivos>\` | Carrega ruas, pontos de interesse e bairros gerados pelo pipeline (\`{ibge}-geo.json\`), com a \`DATABASE_JOBS_URL\` |
| \`pnpm db:docs\` | Regera este arquivo |
| \`pnpm db:backup\` / \`pnpm db:restore\` | Backup do banco e restauração num banco novo ([runbook](runbook.md)) |
| \`pnpm db:pg-tools\` | Baixa o cliente do PostgreSQL 17 (Windows), usado pelo backup e pelos testes dele |
| \`pnpm db:local start\\|stop\\|status\` | PostgreSQL local dos testes ([ADR 0004](adr/0004-banco-de-teste-local.md)) |
| \`pnpm db:test:neon\` | A suíte de \`packages/db\` contra o Neon, com o pooler |

A \`DATABASE_URL\` (dono do banco: migrações, seed, backup) vem do ambiente ou do \`.dev.vars\` (raiz da worktree; senão, a do repositório principal).

## Isolamento por organização (RLS)

O dono do banco ignora o RLS (\`BYPASSRLS\` no Neon): **o produto nunca conecta com a \`DATABASE_URL\`**.

| Papel | Login em | Alcance | Como usar |
|---|---|---|---|
| \`imobiliary_app\` | \`DATABASE_APP_URL\` | A organização do contexto | \`withOrg\`, \`withUser\`, \`resolveHost\` |
| \`imobiliary_public\` | (o mesmo de \`app\`) | Só o que a vitrine mostra, somente leitura | \`withPublicHost\` |
| \`imobiliary_auth\` | \`DATABASE_AUTH_URL\` | Contas, sessões, organizações e vínculos, de todas | só o adaptador do Better Auth |
| \`imobiliary_jobs\` | \`DATABASE_JOBS_URL\` | Uma organização por vez, ou os dados sem organização | \`withJob\`, \`listJobOrganizations\` |
| \`imobiliary_admin\` | \`DATABASE_ADMIN_URL\` | Nada sem registro em \`audit_log\` | \`withAdmin\`, \`withSupport\` |

- Os papéis são do servidor, sem login nem senha; os logins são membros deles. Crie logins só por SQL (\`pnpm db:logins\`): papel criado pelo console do Neon entra no \`neon_superuser\`.
- O contexto vale só dentro da transação (\`set_config(..., true)\`). Fora dos utilitários não há linha nenhuma.
- \`orgId\` vem da sessão ou do host, nunca de um campo do cliente. Rotas públicas leem por \`withPublicHost\`; escrevem por \`resolveHost\` + \`withOrg\`.
- Use um \`Pool\` (ou uma conexão por transação): os utilitários recusam duas transações simultâneas na mesma conexão.
- Administração abre a plataforma, mas leads, visitas e outros dados pessoais só com \`support_grant\` vigente (\`withSupport\`, somente leitura).
- \`admin_plataforma\` só o dono do banco concede.
- Cobrança (\`subscription\`, \`invoice\`): a aplicação só lê. Quem grava o espelho do Asaas são os jobs (\`withJob\`) ou uma função \`SECURITY DEFINER\` auditada.
- Domínio (\`domain\`): a aplicação cadastra pendente, pede nova verificação (\`verificando\`) e remove; não troca host nem tipo. \`ativo\`, \`erro\` e \`verificado_em\` são dos jobs e da administração. Antes de ativar, o job confere no provedor que o host verificado é o da linha (\`cf_hostname_id\` é escrito pela aplicação).
- Tabela nova com \`org_id\`: na mesma migração, ligue o RLS, crie as políticas e dê os \`GRANT\`; acrescente em \`test/fixtures.ts\`. Sem \`GRANT\`, ninguém acessa.
- Consulta sem contexto (token de feed, webhook): crie uma função \`SECURITY DEFINER\` que devolva só o \`org_id\`, como \`app.org_por_host\`.
- A view pública e o desbloqueio são do papel \`imobiliary_vitrine\`, que o dono do banco não herda. Para mudar privilégios deles numa migração: \`SET LOCAL ROLE imobiliary_vitrine\` e depois \`RESET ROLE\`; sem isso o \`GRANT\`/\`REVOKE\` só avisa e não vale. Não ligue \`INHERIT\`: papéis são do servidor inteiro.

## Localização pública (RNF-20)

- \`listing.geom_publica\` é calculada por gatilho a partir de \`geom\`, \`nivel_localizacao\` e \`building_ref\`; valor enviado pela aplicação é ignorado. Exata: o ponto real. Rua: meio do trecho de \`street_segment\` mais próximo (até 300 m), nunca a menos de 60 m do imóvel (então outro ponto da mesma rua). Aproximada, ou rua sem ponto que sirva: deslocamento de 150–400 m.
- O deslocamento é do local, não do imóvel: o primeiro ponto deslocado vira âncora (\`app.ancora_localizacao\`) e os imóveis da mesma organização a até 80 m dela, ou no mesmo \`building_ref\` a até 300 m, somam o mesmo deslocamento. Assim a média de vários anúncios não revela o ponto. Entre organizações o deslocamento é diferente: se fosse igual, bastaria criar um imóvel num ponto escolhido para descobri-lo.
- Rumo e distância saem do segredo de \`app.sal_localizacao\`, aleatório por banco: o código é público. Nenhum papel lê o segredo nem as âncoras; o backup precisa incluir o esquema \`app\`.
- A rua publicada sai sem número, com ou sem vírgula (\`app.rua_sem_numero\`).
- Depois de carregar ruas novas, recalcule com \`withJob\` por organização: \`UPDATE listing SET geom_publica = NULL WHERE nivel_localizacao = 'rua'\`. A carga do pipeline (\`loadMapData\`) já faz isso.
- Carga do entorno (E04-05): o pipeline só substitui as linhas dele (ids \`osm-…\`) em \`poi\`, \`street_segment\` e \`neighborhood\`; as de outras origens, como as do seed, ficam. Quando os pontos de um município mudam de versão sai \`poi.updated\`; sem fila local, a mensagem vai para \`<cache>/filas/poi.updated.ndjson\`.
- Leitura pública de imóveis: só \`vitrine.listing_public\` (\`listingPublic\` no Drizzle), dentro de \`withPublicHost\`. Sem \`geom\`, número, complemento e CEP; rua nos níveis exata e rua; vendido/alugado por 30 dias e sem valores; só organização com CRECI validado e conta em teste, ativa ou inadimplente.
- Coordenada exata para o visitante: só \`unlockedLocation(tx, listingId, sessaoHash)\`, que exige a linha em \`location_unlock\`.
- \`listing_nearby\` guarda distâncias a partir do ponto exato: arredonde pelo nível no servidor (\`nearbyListFor\`, RF-31) antes de responder.
- Feed VRSync (RF-48) e painel leem a tabela \`listing\` pelo papel da aplicação ou de jobs; nunca devolva essas linhas em rota pública.

### Hyperdrive (primeiro deploy)

Uma configuração por login, apontando para a conexão **direta** do Neon e com o cache de consultas **desligado** (o cache usa o texto da consulta como chave e poderia entregar linhas de outra organização):
\`wrangler hyperdrive create imobiliary-app --connection-string="…" --caching-disabled\`.
Nesta execução, a prova é pelo pooler do Neon em modo transação (\`test/rls.test.ts\`, com \`pnpm db:test:neon\`); no primeiro deploy, confira \`caching.disabled\` em cada configuração e repita a consulta para duas organizações por uma rota publicada.

## Nova migração

1. Altere o esquema e rode \`pnpm db:generate --name <nome>\`.
2. Escreva o \`down\` em \`packages/db/migrations/down/<mesmo nome>.sql\` (obrigatório, RNF-12).
3. Revise o SQL: nas chaves estrangeiras compostas com \`set null\`, limite a coluna (\`ON DELETE set null ("listing_id")\`).
4. \`pnpm db:docs\` e \`pnpm verify\`. Migração já publicada não se edita.

## Testes de integração em outros pacotes

Adicione \`@imobiliary/db\` e, no \`vitest.config.ts\`:

\`\`\`ts
export default defineConfig({
  test: {
    globalSetup: ['@imobiliary/db/testing/global-setup'],
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
\`\`\`

\`@imobiliary/db/testing\` oferece \`connectTestDatabase()\` (banco temporário da execução, já migrado),
\`withRollback(db, fn)\` (isola cada teste), \`createTestDatabase()\` (banco próprio; chame \`drop()\`) e
\`connectAs(url, 'app')\` (login temporário de um papel; é assim que se testa com RLS; chame \`close()\`).
O servidor é o da \`TEST_DATABASE_URL\`, senão o PostgreSQL local (ligado sob demanda), senão a
\`DATABASE_URL\`; sem nenhum, a execução falha. Uma execução interrompida à força pode deixar um
banco \`imobiliary_test_*\` para trás (no local, apagado quando o servidor liga de novo).

## Seed e fixtures (E02-05)

\`pnpm db:seed [--imoveis=2000] [--persist-to=<pasta>]\` migra o banco da \`DATABASE_URL\` e recria, numa transação:

- "Marina Toledo Imóveis (Exemplo)" (\`marina-toledo\`): os 8 imóveis do protótipo, com os mesmos ids e slugs dos stubs, fotos, leads, visita e entorno;
- "Imobiliária Horizonte (Exemplo)" (\`imobiliaria-exemplo\`): dono, 3 corretores e 200 imóveis aleatórios no ABC (\`--imoveis\` muda o total);
- ruas, pontos de interesse e bairros de Santo André vindos do protótipo (versão \`m0-prototipo\`).

Só apaga o que é dele (\`org-demo\`, ids \`fix-*\` e essa versão geográfica). Recusa banco que pareça de produção (ambiente ou nome com \`prod\`, ou conta com e-mail que não é de teste). Tudo é fictício.

As fotos vão para o bucket \`imobiliary-dev-media\` do R2 local, na pasta de \`apps/tiles\` (\`$PIPELINE_CACHE/r2\` ou \`pipeline/.cache/r2\` do checkout principal), chave \`demo/{imovel}/{foto}\`. Um \`wrangler dev\` só as enxerga com \`--persist-to\` nessa pasta.

Em testes: \`@imobiliary/db/fixtures\` (sem banco: \`brokerageFixture()\`, \`abcFixture(200 | 2000)\`, \`loadFixtures()\` para o teste de carga, \`fixtureCards()\` para o mapa), \`insertFixtures\`/\`removeFixtures\` em \`@imobiliary/db/fixtures/insert\` (conexão do dono) e \`seedDatabase\` em \`@imobiliary/db/seed\`. A mesma \`semente\` e o mesmo \`agora\` geram os mesmos dados.


## Convenções

- Ids são texto opaco (o banco gera um UUID; o Better Auth gera os dele).
- Momentos em \`timestamptz\`; valores em reais (\`numeric\`, 2 casas); custo de IA em dólares.
- Enums das entidades vêm de \`@imobiliary/shared/contracts\`: mudar o contrato (ADR) pede migração.
- A UF do imóvel não é coluna: sai de \`ufFromCodigoIbge\`.
- Imóvel com lead, visita ou desbloqueio não pode ser apagado: a lixeira é \`excluido_em\`, e a exclusão definitiva só vale para imóvel sem contato.
- Colunas em \`snake_case\`; no Drizzle, \`camelCase\` (tabelas internas do Better Auth mantêm os nomes dele). Mapeamento em \`packages/db/src/auth.ts\`.
- Toda tabela de dados de uma organização tem \`org_id\` (base do RLS, E02-02); filhas usam chave composta \`(pai_id, org_id)\`, então não há referência cruzada entre organizações.
- Geometrias em SRID 4326. \`listing.geom\` é a coordenada exata e nunca sai sem permissão (RNF-20).
- \`listing.busca\` (\`tsvector\` em português, sem acentos) cobre título, bairro, cidade e descrição. A rua fica fora: na busca pública, não filtre por \`rua\` (índice trigram é para o painel).
- Compare sem acentos com \`public.f_unaccent(coluna)\`, que usa os índices trigram.
- \`subscription\` e \`invoice\` impedem apagar a organização; \`audit_log\` não tem chaves estrangeiras.

## Diagramas

As ligações \`org_id → organization\` foram omitidas fora do primeiro diagrama.
`;

const mermaidType = (sqlType: string) =>
  sqlType
    .replace('timestamp with time zone', 'timestamptz')
    .replace(/^numeric\(.*\)$/, 'numeric')
    .replace(/\(([^)]*)\)/, (_, args: string) => `_${args.replaceAll(/[ ,]+/g, '_')}`);

// Ordem alfabética: a ordem dos exports de um módulo muda entre o Node e o Vitest.
const byName = (a: string, b: string) => (a < b ? -1 : 1);

const tablesOf = (module: Record<string, unknown>) =>
  Object.values(module)
    .filter((value) => is(value, PgTable))
    .map((table) => getTableConfig(table))
    .sort((a, b) => byName(a.name, b.name));

function diagram(module: Record<string, unknown>, index: number): string {
  const entities: string[] = [];
  const relations = new Set<string>();
  for (const table of tablesOf(module)) {
    const foreign = table.foreignKeys.map((fk) => {
      const reference = fk.reference();
      return {
        columns: reference.columns.map((c) => c.name),
        parent: getTableConfig(reference.foreignTable).name,
      };
    });
    const primary = new Set(table.primaryKeys.flatMap((pk) => pk.columns.map((c) => c.name)));
    const attributes = table.columns.map((column) => {
      const keys = [
        column.primary || primary.has(column.name) ? 'PK' : '',
        foreign.some((f) => f.columns[0] === column.name) ? 'FK' : '',
        column.isUnique ? 'UK' : '',
      ].filter(Boolean);
      return `    ${mermaidType(column.getSQLType())} ${column.name}${keys.length ? ` ${keys.join(', ')}` : ''}`;
    });
    entities.push(`  ${table.name} {\n${attributes.join('\n')}\n  }`);
    for (const { columns, parent } of foreign) {
      if (index > 0 && columns[0] === 'org_id') continue;
      const required = table.columns.find((c) => c.name === columns[0])?.notNull;
      relations.add(`  ${parent} ${required ? '||' : '|o'}--o{ ${table.name} : ${columns[0]}`);
    }
  }
  return ['```mermaid', 'erDiagram', ...relations, ...entities, '```'].join('\n');
}

export function renderDocs(): string {
  const diagrams = groups.map(
    ([title, module], index) => `### ${title}\n\n${diagram(module, index)}\n`,
  );
  const values = Object.values(enums)
    .filter(isPgEnum)
    .sort((a, b) => byName(a.enumName, b.enumName))
    .map((e) => `| \`${e.enumName}\` | ${e.enumValues.join(', ')} |`);
  return `${INTRO}\n${diagrams.join('\n')}\n## Enums\n\n| Tipo | Valores |\n|---|---|\n${values.join('\n')}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  writeFileSync(DOCS_PATH, renderDocs());
  console.log('docs/db.md gerado.');
}

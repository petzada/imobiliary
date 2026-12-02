# Banco de dados

<!-- Gerado por `pnpm db:docs` (packages/db/src/docs.ts). Não edite à mão. -->

Neon PostgreSQL 17 + PostGIS (D6). Esquema em `packages/db/src/schema`, SQL em `packages/db/migrations`.

## Comandos

| Comando | O que faz |
|---|---|
| `pnpm db:migrate` | Aplica as migrações pendentes no banco da `DATABASE_URL` |
| `pnpm db:rollback` | Desfaz a última (`--steps=N` ou `--all`) |
| `pnpm db:generate --name <nome>` | Gera a migração a partir do esquema Drizzle |
| `pnpm db:logins [--rotate]` | Gera os logins dos papéis e grava as strings no `.dev.vars` |
| `pnpm db:seed` | Recria os dados de demonstração (abaixo) |
| `pnpm db:load-geo <arquivos>` | Carrega ruas, pontos de interesse e bairros gerados pelo pipeline (`{ibge}-geo.json`), com a `DATABASE_JOBS_URL` |
| `pnpm db:docs` | Regera este arquivo |
| `pnpm db:backup` / `pnpm db:restore` | Backup do banco e restauração num banco novo ([runbook](runbook.md)) |
| `pnpm db:pg-tools` | Baixa o cliente do PostgreSQL 17 (Windows), usado pelo backup e pelos testes dele |
| `pnpm db:local start\|stop\|status` | PostgreSQL local dos testes ([ADR 0004](adr/0004-banco-de-teste-local.md)) |
| `pnpm db:test:neon` | A suíte de `packages/db` contra o Neon, com o pooler |

A `DATABASE_URL` (dono do banco: migrações, seed, backup) vem do ambiente ou do `.dev.vars` (raiz da worktree; senão, a do repositório principal).

## Isolamento por organização (RLS)

O dono do banco ignora o RLS (`BYPASSRLS` no Neon): **o produto nunca conecta com a `DATABASE_URL`**.

| Papel | Login em | Alcance | Como usar |
|---|---|---|---|
| `imobiliary_app` | `DATABASE_APP_URL` | A organização do contexto | `withOrg`, `withUser`, `resolveHost` |
| `imobiliary_public` | (o mesmo de `app`) | Só o que a vitrine mostra, somente leitura | `withPublicHost` |
| `imobiliary_auth` | `DATABASE_AUTH_URL` | Contas, sessões, organizações e vínculos, de todas | só o adaptador do Better Auth |
| `imobiliary_jobs` | `DATABASE_JOBS_URL` | Uma organização por vez, ou os dados sem organização | `withJob`, `listJobOrganizations` |
| `imobiliary_admin` | `DATABASE_ADMIN_URL` | Nada sem registro em `audit_log` | `withAdmin`, `withSupport` |

- Os papéis são do servidor, sem login nem senha; os logins são membros deles. Crie logins só por SQL (`pnpm db:logins`): papel criado pelo console do Neon entra no `neon_superuser`.
- O contexto vale só dentro da transação (`set_config(..., true)`). Fora dos utilitários não há linha nenhuma.
- `orgId` vem da sessão ou do host, nunca de um campo do cliente. Rotas públicas leem por `withPublicHost`; escrevem por `resolveHost` + `withOrg`.
- Use um `Pool` (ou uma conexão por transação): os utilitários recusam duas transações simultâneas na mesma conexão.
- Administração abre a plataforma, mas leads, visitas e outros dados pessoais só com `support_grant` vigente (`withSupport`, somente leitura).
- `admin_plataforma` só o dono do banco concede.
- Cobrança (`subscription`, `invoice`): a aplicação só lê. Quem grava o espelho do Asaas são os jobs (`withJob`) ou uma função `SECURITY DEFINER` auditada.
- Domínio (`domain`): a aplicação cadastra pendente, pede nova verificação (`verificando`) e remove; não troca host nem tipo. `ativo`, `erro` e `verificado_em` são dos jobs e da administração. Antes de ativar, o job confere no provedor que o host verificado é o da linha (`cf_hostname_id` é escrito pela aplicação).
- Tabela nova com `org_id`: na mesma migração, ligue o RLS, crie as políticas e dê os `GRANT`; acrescente em `test/fixtures.ts`. Sem `GRANT`, ninguém acessa.
- Consulta sem contexto (token de feed, webhook): crie uma função `SECURITY DEFINER` que devolva só o `org_id`, como `app.org_por_host`.
- A view pública e o desbloqueio são do papel `imobiliary_vitrine`, que o dono do banco não herda. Para mudar privilégios deles numa migração: `SET LOCAL ROLE imobiliary_vitrine` e depois `RESET ROLE`; sem isso o `GRANT`/`REVOKE` só avisa e não vale. Não ligue `INHERIT`: papéis são do servidor inteiro.

## Localização pública (RNF-20)

- `listing.geom_publica` é calculada por gatilho a partir de `geom`, `nivel_localizacao` e `building_ref`; valor enviado pela aplicação é ignorado. Exata: o ponto real. Rua: meio do trecho de `street_segment` mais próximo (até 300 m), nunca a menos de 60 m do imóvel (então outro ponto da mesma rua). Aproximada, ou rua sem ponto que sirva: deslocamento de 150–400 m.
- O deslocamento é do local, não do imóvel: o primeiro ponto deslocado vira âncora (`app.ancora_localizacao`) e os imóveis da mesma organização a até 80 m dela, ou no mesmo `building_ref` a até 300 m, somam o mesmo deslocamento. Assim a média de vários anúncios não revela o ponto. Entre organizações o deslocamento é diferente: se fosse igual, bastaria criar um imóvel num ponto escolhido para descobri-lo.
- Rumo e distância saem do segredo de `app.sal_localizacao`, aleatório por banco: o código é público. Nenhum papel lê o segredo nem as âncoras; o backup precisa incluir o esquema `app`.
- A rua publicada sai sem número, com ou sem vírgula (`app.rua_sem_numero`).
- Depois de carregar ruas novas, recalcule com `withJob` por organização: `UPDATE listing SET geom_publica = NULL WHERE nivel_localizacao = 'rua'`. A carga do pipeline (`loadMapData`) já faz isso.
- Carga do entorno (E04-05): o pipeline só substitui as linhas dele (ids `osm-…`) em `poi`, `street_segment` e `neighborhood`; as de outras origens, como as do seed, ficam. Quando os pontos de um município mudam de versão sai `poi.updated`; sem fila local, a mensagem vai para `<cache>/filas/poi.updated.ndjson`.
- Leitura pública de imóveis: só `vitrine.listing_public` (`listingPublic` no Drizzle), dentro de `withPublicHost`. Sem `geom`, número, complemento e CEP; rua nos níveis exata e rua; vendido/alugado por 30 dias e sem valores; só organização com CRECI validado e conta em teste, ativa ou inadimplente.
- Coordenada exata para o visitante: só `unlockedLocation(tx, listingId, sessaoHash)`, que exige a linha em `location_unlock`.
- `listing_nearby` guarda distâncias a partir do ponto exato: arredonde pelo nível no servidor (`nearbyListFor`, RF-31) antes de responder.
- Feed VRSync (RF-48) e painel leem a tabela `listing` pelo papel da aplicação ou de jobs; nunca devolva essas linhas em rota pública.

### Hyperdrive (primeiro deploy)

Uma configuração por login, apontando para a conexão **direta** do Neon e com o cache de consultas **desligado** (o cache usa o texto da consulta como chave e poderia entregar linhas de outra organização):
`wrangler hyperdrive create imobiliary-app --connection-string="…" --caching-disabled`.
Nesta execução, a prova é pelo pooler do Neon em modo transação (`test/rls.test.ts`, com `pnpm db:test:neon`); no primeiro deploy, confira `caching.disabled` em cada configuração e repita a consulta para duas organizações por uma rota publicada.

## Nova migração

1. Altere o esquema e rode `pnpm db:generate --name <nome>`.
2. Escreva o `down` em `packages/db/migrations/down/<mesmo nome>.sql` (obrigatório, RNF-12).
3. Revise o SQL: nas chaves estrangeiras compostas com `set null`, limite a coluna (`ON DELETE set null ("listing_id")`).
4. `pnpm db:docs` e `pnpm verify`. Migração já publicada não se edita.

## Testes de integração em outros pacotes

Adicione `@imobiliary/db` e, no `vitest.config.ts`:

```ts
export default defineConfig({
  test: {
    globalSetup: ['@imobiliary/db/testing/global-setup'],
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
```

`@imobiliary/db/testing` oferece `connectTestDatabase()` (banco temporário da execução, já migrado),
`withRollback(db, fn)` (isola cada teste), `createTestDatabase()` (banco próprio; chame `drop()`) e
`connectAs(url, 'app')` (login temporário de um papel; é assim que se testa com RLS; chame `close()`).
O servidor é o da `TEST_DATABASE_URL`, senão o PostgreSQL local (ligado sob demanda), senão a
`DATABASE_URL`; sem nenhum, a execução falha. Uma execução interrompida à força pode deixar um
banco `imobiliary_test_*` para trás (no local, apagado quando o servidor liga de novo).

## Seed e fixtures (E02-05)

`pnpm db:seed [--imoveis=2000] [--persist-to=<pasta>]` migra o banco da `DATABASE_URL` e recria, numa transação:

- "Marina Toledo Imóveis (Exemplo)" (`marina-toledo`): os 8 imóveis do protótipo, com os mesmos ids e slugs dos stubs, fotos, leads, visita e entorno;
- "Imobiliária Horizonte (Exemplo)" (`imobiliaria-exemplo`): dono, 3 corretores e 200 imóveis aleatórios no ABC (`--imoveis` muda o total);
- ruas, pontos de interesse e bairros de Santo André vindos do protótipo (versão `m0-prototipo`).

Só apaga o que é dele (`org-demo`, ids `fix-*` e essa versão geográfica). Recusa banco que pareça de produção (ambiente ou nome com `prod`, ou conta com e-mail que não é de teste). Tudo é fictício.

As fotos vão para o bucket `imobiliary-dev-media` do R2 local, na pasta de `apps/tiles` (`$PIPELINE_CACHE/r2` ou `pipeline/.cache/r2` do checkout principal), chave `demo/{imovel}/{foto}`. Um `wrangler dev` só as enxerga com `--persist-to` nessa pasta.

Em testes: `@imobiliary/db/fixtures` (sem banco: `brokerageFixture()`, `abcFixture(200 | 2000)`, `loadFixtures()` para o teste de carga, `fixtureCards()` para o mapa), `insertFixtures`/`removeFixtures` em `@imobiliary/db/fixtures/insert` (conexão do dono) e `seedDatabase` em `@imobiliary/db/seed`. A mesma `semente` e o mesmo `agora` geram os mesmos dados.


## Convenções

- Ids são texto opaco (o banco gera um UUID; o Better Auth gera os dele).
- Momentos em `timestamptz`; valores em reais (`numeric`, 2 casas); custo de IA em dólares.
- Enums das entidades vêm de `@imobiliary/shared/contracts`: mudar o contrato (ADR) pede migração.
- A UF do imóvel não é coluna: sai de `ufFromCodigoIbge`.
- Imóvel com lead, visita ou desbloqueio não pode ser apagado: a lixeira é `excluido_em`, e a exclusão definitiva só vale para imóvel sem contato.
- Colunas em `snake_case`; no Drizzle, `camelCase` (tabelas internas do Better Auth mantêm os nomes dele). Mapeamento em `packages/db/src/auth.ts`.
- Toda tabela de dados de uma organização tem `org_id` (base do RLS, E02-02); filhas usam chave composta `(pai_id, org_id)`, então não há referência cruzada entre organizações.
- Geometrias em SRID 4326. `listing.geom` é a coordenada exata e nunca sai sem permissão (RNF-20).
- `listing.busca` (`tsvector` em português, sem acentos) cobre título, bairro, cidade e descrição. A rua fica fora: na busca pública, não filtre por `rua` (índice trigram é para o painel).
- Compare sem acentos com `public.f_unaccent(coluna)`, que usa os índices trigram.
- `subscription` e `invoice` impedem apagar a organização; `audit_log` não tem chaves estrangeiras.

## Diagramas

As ligações `org_id → organization` foram omitidas fora do primeiro diagrama.

### Contas e organizações (Better Auth)

```mermaid
erDiagram
  user ||--o{ account : user_id
  organization ||--o{ invitation : org_id
  user ||--o{ invitation : convidado_por
  organization ||--o{ membership : org_id
  user ||--o{ membership : user_id
  user ||--o{ session : user_id
  user ||--o{ two_factor : user_id
  account {
    text id PK
    text user_id FK
    text account_id
    text provider_id
    text access_token
    text refresh_token
    text id_token
    timestamptz access_token_expires_at
    timestamptz refresh_token_expires_at
    text scope
    text password
    timestamptz created_at
    timestamptz updated_at
  }
  invitation {
    text id PK
    text org_id FK
    text email
    papel papel
    text token UK
    convite_status status
    timestamptz expira_em
    text convidado_por FK
    timestamptz criado_em
  }
  membership {
    text id PK
    text org_id FK
    text user_id FK
    papel papel
    boolean ativo
    boolean rodizio
    timestamptz criado_em
  }
  organization {
    text id PK
    org_tipo tipo
    text nome
    text nome_vitrine
    text slug UK
    text creci_numero
    text creci_uf
    creci_tipo creci_tipo
    timestamptz creci_validado_em
    text logo
    boolean marca_dagua
    regra_leads regra_leads
    boolean corretor_ve_carteira
    boolean beta
    text plano_id
    status_conta status_conta
    timestamptz teste_termina_em
    text import_feed_url
    text metadata
    timestamptz criado_em
    timestamptz atualizado_em
  }
  rate_limit {
    text id PK
    text key UK
    integer count
    bigint last_request
  }
  session {
    text id PK
    text user_id FK
    text token UK
    timestamptz expires_at
    text ip_address
    text user_agent
    text active_organization_id
    timestamptz created_at
    timestamptz updated_at
  }
  two_factor {
    text id PK
    text user_id FK
    text secret
    text backup_codes
    boolean verified
    integer failed_verification_count
    timestamptz locked_until
  }
  user {
    text id PK
    text nome
    text email UK
    boolean email_verificado
    text avatar
    text telefone
    text creci
    text creci_uf
    text bio
    text[] bairros_atendidos
    jsonb redes
    boolean aviso_whatsapp_optin
    jsonb preferencias_notificacao
    boolean two_factor_enabled
    boolean admin_plataforma
    timestamptz criado_em
    timestamptz atualizado_em
  }
  verification {
    text id PK
    text identifier
    text value
    timestamptz expires_at
    timestamptz created_at
    timestamptz updated_at
  }
```

### Imóveis

```mermaid
erDiagram
  user ||--o{ listing : responsavel_id
  poi ||--o{ listing_nearby : poi_id
  listing ||--o{ listing_nearby : listing_id
  listing ||--o{ listing_photo : listing_id
  listing {
    text id PK
    text org_id FK
    text responsavel_id FK
    text codigo
    text slug
    listing_status status
    finalidade finalidade
    imovel_tipo tipo
    text titulo
    text descricao
    numeric preco
    numeric condominio
    numeric iptu_anual
    numeric area_util
    numeric area_total
    smallint quartos
    smallint suites
    smallint banheiros
    smallint vagas
    smallint andar
    smallint pavimentos
    smallint ano
    boolean aceita_pet
    boolean mobiliado
    text[] caracteristicas
    text tour_url
    text cep
    text rua
    text numero
    text complemento
    text bairro
    text cidade
    text codigo_ibge
    geometry_Point_4326 geom
    nivel_localizacao nivel_localizacao
    geometry_Point_4326 geom_publica
    timestamptz localizacao_confirmada_em
    text building_ref
    import_origem import_fonte
    text import_id_externo
    timestamptz publicado_em
    timestamptz confirmado_em
    timestamptz alerta_disponibilidade_em
    timestamptz vendido_em
    timestamptz excluido_em
    timestamptz criado_em
    timestamptz atualizado_em
    tsvector busca
  }
  listing_nearby {
    text org_id FK
    text listing_id PK, FK
    poi_categoria categoria PK
    text poi_id FK
    integer distancia_m
    text versao_poi
    timestamptz calculado_em
  }
  listing_photo {
    text id PK
    text org_id FK
    text listing_id FK
    text r2_key UK
    integer ordem
    boolean capa
    integer largura
    integer altura
    integer bytes
    text tipo_mime
    text phash
    comodo comodo_ia
    comodo comodo_editado
    jsonb qualidade_flags
    foto_status status
    text erro
    timestamptz criado_em
    timestamptz atualizado_em
  }
```

### Geografia e caches (globais)

```mermaid
erDiagram
  cep_cache {
    text chave PK
    jsonb resultado
    text fonte
    timestamptz criado_em
  }
  geocode_cache {
    text chave PK
    jsonb resultado
    text fonte
    timestamptz criado_em
  }
  municipality_coverage {
    text codigo_ibge PK
    text nome
    text uf
    cobertura_status status
    text versao
    text erro
    timestamptz publicado_em
    timestamptz criado_em
    timestamptz atualizado_em
  }
  neighborhood {
    text id PK
    text nome
    text cidade
    text codigo_ibge
    geometry_Geometry_4326 geom
    text versao
  }
  poi {
    text id PK
    poi_categoria categoria
    text nome
    geometry_Point_4326 geom
    text fonte
    text versao
    text codigo_ibge
  }
  street_segment {
    text id PK
    text nome
    text classe
    geometry_LineString_4326 geom
    text codigo_ibge
    text versao
  }
```

### Leads, visitas e denúncias

```mermaid
erDiagram
  user |o--o{ lead : atribuido_a
  listing ||--o{ lead : listing_id
  user |o--o{ lead_event : autor_id
  lead ||--o{ lead_event : lead_id
  lead ||--o{ location_unlock : lead_id
  listing ||--o{ location_unlock : listing_id
  user |o--o{ report : resolvido_por
  listing |o--o{ report : listing_id
  lead ||--o{ visit : lead_id
  listing ||--o{ visit : listing_id
  lead {
    text id PK
    text org_id FK
    text listing_id FK
    text nome
    text telefone
    text email
    lead_origem origem
    jsonb utm
    boolean consentimento_marketing
    text consentimento_texto_versao
    text ip_hash
    lead_status status
    text atribuido_a FK
    timestamptz ultimo_contato_em
    timestamptz anonimizado_em
    timestamptz criado_em
    timestamptz atualizado_em
  }
  lead_event {
    text id PK
    text org_id FK
    text lead_id FK
    lead_evento_tipo tipo
    text autor_id FK
    text nota
    jsonb dados
    timestamptz criado_em
  }
  location_unlock {
    text id PK
    text org_id FK
    text listing_id FK
    text lead_id FK
    text sessao_hash
    text ip_hash
    timestamptz liberado_em
  }
  report {
    text id PK
    text org_id FK
    text listing_id FK
    denuncia_motivo motivo
    text detalhe
    denuncia_status status
    text resolucao
    text resolvido_por FK
    text ip_hash
    timestamptz criado_em
    timestamptz resolvido_em
  }
  visit {
    text id PK
    text org_id FK
    text lead_id FK
    text listing_id FK
    date data
    visita_periodo periodo
    time horario
    visita_status status
    text token_confirmacao UK
    timestamptz confirmado_em
    timestamptz criado_em
    timestamptz atualizado_em
  }
```

### Operação, cobrança e LGPD

```mermaid
erDiagram
  user |o--o{ ai_job : user_id
  listing |o--o{ ai_job : listing_id
  user |o--o{ creci_review : revisor_id
  user |o--o{ export_job : criado_por
  import_job ||--o{ import_item : job_id
  listing |o--o{ import_item : listing_id
  user |o--o{ import_job : criado_por
  subscription ||--o{ invoice : subscription_id
  user |o--o{ notification : user_id
  lead |o--o{ notification : lead_id
  user ||--o{ push_subscription : user_id
  user ||--o{ support_grant : concedido_por
  listing |o--o{ usage_daily : listing_id
  ai_job {
    text id PK
    text org_id FK
    text user_id FK
    text listing_id FK
    ai_tipo tipo
    text modelo
    text prompt_versao
    integer tokens_entrada
    integer tokens_saida
    numeric custo_estimado
    job_status status
    jsonb resultado
    text erro
    timestamptz criado_em
    timestamptz concluido_em
  }
  audit_log {
    text id PK
    text org_id
    text ator_id
    text acao
    text alvo
    jsonb dados
    text ip_hash
    timestamptz criado_em
  }
  consent {
    text id PK
    text org_id FK
    titular_tipo titular_tipo
    text titular_id
    consentimento_finalidade finalidade
    text texto_versao
    timestamptz concedido_em
    timestamptz revogado_em
    text ip_hash
  }
  creci_review {
    text id PK
    text org_id FK
    text revisor_id FK
    creci_decisao decisao
    text motivo
    timestamptz criado_em
  }
  domain {
    text id PK
    text org_id FK
    text host UK
    dominio_tipo tipo
    dominio_status status_ssl
    text erro_motivo
    text cf_hostname_id
    jsonb verificacao
    timestamptz verificado_em
    timestamptz criado_em
    timestamptz atualizado_em
  }
  export_job {
    text id PK
    text org_id FK
    text criado_por FK
    export_tipo tipo
    job_status status
    text r2_key
    text erro
    timestamptz expira_em
    timestamptz criado_em
    timestamptz concluido_em
  }
  feature_flag {
    text id PK
    text chave
    text org_id FK
    jsonb valor
    timestamptz atualizado_em
  }
  feed_export {
    text id PK
    text org_id FK
    feed_formato formato
    text token UK
    timestamptz ultima_geracao
    timestamptz criado_em
  }
  import_item {
    text id PK
    text org_id FK
    text job_id FK
    text listing_id FK
    text id_externo
    integer linha
    import_item_status status
    jsonb erros
    timestamptz criado_em
  }
  import_job {
    text id PK
    text org_id FK
    text criado_por FK
    import_origem origem
    job_status status
    text url
    text r2_key
    integer total
    integer importados
    jsonb erros
    timestamptz criado_em
    timestamptz concluido_em
  }
  invoice {
    text id PK
    text org_id FK
    text subscription_id FK
    text asaas_id UK
    fatura_status status
    numeric valor
    date vencimento
    timestamptz pago_em
    text url_fatura
    text url_nfse
    timestamptz criado_em
    timestamptz atualizado_em
  }
  notification {
    text id PK
    text org_id FK
    text user_id FK
    text lead_id FK
    aviso_canal canal
    text tipo
    aviso_status status
    integer tentativas
    text erro
    text externo_id
    jsonb dados
    timestamptz criado_em
    timestamptz enviado_em
  }
  privacy_request {
    text id PK
    text org_id FK
    text contato_hash
    pedido_titular_tipo tipo
    pedido_titular_status status
    text codigo_hash
    timestamptz codigo_expira_em
    integer tentativas
    timestamptz prazo_em
    timestamptz resolvido_em
    timestamptz criado_em
  }
  push_subscription {
    text id PK
    text user_id FK
    text endpoint UK
    jsonb chaves
    timestamptz criado_em
  }
  subscription {
    text id PK
    text org_id FK
    text asaas_id UK
    text asaas_cliente_id
    plano plano
    cobranca_ciclo ciclo
    forma_pagamento forma_pagamento
    integer assentos
    assinatura_status status
    numeric valor
    date vencimento
    timestamptz periodo_fim
    timestamptz cancelado_em
    text cancelamento_motivo
    timestamptz criado_em
    timestamptz atualizado_em
  }
  support_grant {
    text id PK
    text org_id FK
    text concedido_por FK
    timestamptz expira_em
    timestamptz revogado_em
    timestamptz criado_em
  }
  usage_daily {
    text id PK
    text org_id FK
    text listing_id FK
    date dia
    evento_uso evento
    integer total
  }
  webhook_event {
    text id PK
    text fonte
    text evento_id
    timestamptz recebido_em
    timestamptz processado_em
  }
```

## Enums

| Tipo | Valores |
|---|---|
| `ai_tipo` | texto, fotos |
| `assinatura_status` | pendente, ativa, inadimplente, cancelada |
| `aviso_canal` | whatsapp, email, push |
| `aviso_status` | pendente, enviado, entregue, falhou |
| `cobertura_status` | fila, gerando, publicado, erro |
| `cobranca_ciclo` | mensal, anual |
| `comodo` | fachada, sala, cozinha, quarto, suite, banheiro, varanda, area_gourmet, area_servico, escritorio, garagem, quintal, piscina, area_lazer, vista, planta, outro |
| `consentimento_finalidade` | contato, marketing, aviso_whatsapp, termos, dpa |
| `convite_status` | pending, accepted, rejected, canceled |
| `creci_decisao` | aprovado, recusado |
| `creci_tipo` | F, J |
| `denuncia_motivo` | indisponivel, informacao_errada, suspeita_golpe |
| `denuncia_status` | aberta, resolvida, arquivada |
| `dominio_status` | pendente, verificando, ativo, erro |
| `dominio_tipo` | subdominio, proprio |
| `evento_uso` | vitrine_view, listing_open, contact_click, share |
| `export_tipo` | completa, feed |
| `fatura_status` | pendente, paga, vencida, cancelada, estornada |
| `feed_formato` | vrsync |
| `finalidade` | venda, locacao |
| `forma_pagamento` | pix, boleto, cartao |
| `foto_status` | enviando, processando, pronta, erro |
| `imovel_tipo` | apartamento, casa, sobrado, terreno, comercial |
| `import_item_status` | importado, aviso, erro |
| `import_origem` | xml, url, csv |
| `job_status` | pendente, processando, concluido, erro |
| `lead_evento_tipo` | criacao, status, nota, atribuicao, aviso, visita, desbloqueio |
| `lead_origem` | whatsapp, visita, localizacao |
| `lead_status` | novo, em_atendimento, visita_marcada, perdido, fechado |
| `listing_status` | rascunho, publicado, pausado, reservado, vendido, alugado |
| `nivel_localizacao` | exata, rua, aproximada |
| `org_tipo` | autonomo, imobiliaria |
| `papel` | owner, admin, corretor, assistente |
| `pedido_titular_status` | aguardando_verificacao, aberto, resolvido, recusado |
| `pedido_titular_tipo` | acesso, correcao, exclusao, portabilidade |
| `plano` | corretor, imobiliaria |
| `poi_categoria` | estacao, escola, saude, mercado, parque, shopping |
| `regra_leads` | responsavel, rodizio |
| `status_conta` | em_validacao, teste, ativa, inadimplente, cancelada, suspensa |
| `titular_tipo` | lead, usuario, org |
| `visita_periodo` | manha, tarde, noite |
| `visita_status` | solicitada, agendada, confirmada, cancelada, realizada |

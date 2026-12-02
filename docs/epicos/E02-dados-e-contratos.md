# E02 — Banco de dados e contratos

Milestone: **M0** · Trilha: **E (Plataforma)** · Área de código: `packages/db`, `packages/shared`
Referências no PRD: §10.5 (contratos), §11 (banco), D6, D3, RNF-11, RNF-20, RNF-21

**Objetivo:** congelar o modelo de dados e os contratos (tipos, endpoints, eventos) no início, para que vitrine, painel, mapa e jobs sejam construídos em paralelo contra a mesma interface.
**Escopo:** esquema completo com PostGIS e RLS, regras de localização pública, contratos Zod de todas as entidades e endpoints, seed de demonstração, backup.
**Entrega esperada:** pacote `@imobiliary/db` com migrações e testes de isolamento verdes; pacote `@imobiliary/shared` com todos os contratos do §10.5; seed que reproduz a vitrine do protótipo.
**Não fazer:** lógica de tela; integrações externas; mudar contrato depois do M0 sem registrar ADR em `docs/adr/` (§19.6).

---

### E02-01 Esquema e migrações
- **Objetivo:** todas as tabelas do §11.1 criadas.
- **Escopo:** Drizzle + drizzle-kit; extensões `postgis`, `pg_trgm`, `unaccent`; tabelas, chaves, enums (status, finalidade, tipo, nível de localização, papéis); índices do §11.2; `geom` e `geom_publica` em SRID 4326.
- **Entrega esperada:** `migrate up/down` limpos numa branch Neon; diagrama gerado em `docs/db.md`.
- **Não fazer:** pgvector (V2); dados de exemplo (E02-05).
- **Depende de:** E01-01 · **RF/RNF:** RNF-12 · **Tamanho:** M

### E02-02 Isolamento por organização (RLS)
- **Objetivo:** impossível ler ou alterar dados de outra organização, mesmo com bug.
- **Escopo:** políticas RLS em toda tabela com `org_id`; papel da aplicação sem `BYPASSRLS`; `SET LOCAL app.org_id`/`app.user_id` dentro de transação explícita; papel separado para jobs com escopo explícito; funções de admin auditadas; cache de consultas do Hyperdrive desligado para a aplicação.
- **Entrega esperada:** suíte de testes que tenta ler/escrever entre duas organizações em todas as tabelas e falha como esperado, inclusive passando pelo Hyperdrive com a mesma consulta para duas organizações seguidas.
- **Não fazer:** permissões finas por papel dentro da organização (E12-02).
- **Depende de:** E02-01 · **RF/RNF:** RNF-21 · **Tamanho:** M

### E02-03 Contratos de entidades (Zod)
- **Objetivo:** uma única definição de cada dado, usada no cliente, no servidor e nos jobs.
- **Escopo:** `ListingPrivate`, `ListingPublic` (sem `geom` exata), `ListingCard`, `Photo`, `Lead`, `Visit`, `Org`, `Membership`, `Filters` (serializável em URL), `Nearby`; validações do RF-42; formatadores pt-BR (BRL, m², IPTU anual→mensal, datas no fuso de São Paulo).
- **Entrega esperada:** testes de validação e de formatação; nenhum tipo de entidade declarado fora deste pacote.
- **Não fazer:** contratos de V2 (empreendimento, buscas salvas).
- **Depende de:** E01-01 · **RF/RNF:** RF-32, RF-42, RNF-71 · **Tamanho:** M

### E02-04 Localização pública por nível
- **Objetivo:** a coordenada exata nunca vaza (RNF-20).
- **Escopo:** função que gera `geom_publica` por nível (exata = ponto real; rua = ponto no meio do trecho de rua mais próximo, a partir de `street_segment` — no M0 o seed traz as ruas de Santo André; o E04-05 carrega o resto; aproximada = deslocamento determinístico de 150–400 m com semente pelo id); view `listing_public` sem `geom`, número e complemento; função de desbloqueio que só devolve `geom` com registro em `location_unlock`.
- **Entrega esperada:** testes: (1) nenhuma coluna exata na view pública; (2) mesma `geom_publica` em execuções repetidas; (3) desbloqueio sem registro falha.
- **Não fazer:** tela de desbloqueio (E11-03).
- **Depende de:** E02-01 · **RF/RNF:** D3, RF-33, RNF-20 · **Tamanho:** M

### E02-05 Seed de demonstração e fixtures
- **Objetivo:** todas as trilhas desenvolvem com dados realistas desde o M0.
- **Escopo:** organização "Marina Toledo Imóveis (Exemplo)", os 8 imóveis do protótipo com coordenadas reais, fotos de exemplo no R2 de dev, leads e visitas fictícios; `street_segment`, `poi` e `neighborhood` de Santo André (do protótipo) para o M0; fixture de imobiliária com 3 corretores; fixtures de 200 e 2.000 imóveis aleatórios no ABC (performance do mapa) e ampliada para o teste de carga (E20-10).
- **Entrega esperada:** `pnpm db:seed` recria tudo numa branch Neon em < 1 min.
- **Não fazer:** dados reais de clientes.
- **Depende de:** E02-01, E02-04 · **RF/RNF:** RF-06 · **Tamanho:** S

### E02-06 Contratos de API, server functions e eventos
- **Objetivo:** congelar a interface entre trilhas.
- **Escopo:** tipos de entrada/saída de cada item do §10.5 (HTTP públicos, server functions do painel, webhooks, mensagens de fila); versionamento `v1`; erros padronizados (`code`, `message` em português).
- **Entrega esperada:** pacote exporta todos os contratos; stub de cada endpoint retornando dados do seed, para que vitrine e painel avancem antes da implementação real.
- **Não fazer:** implementação real dos endpoints (cada épico implementa os seus).
- **Depende de:** E02-03 · **RF/RNF:** §10.5 · **Tamanho:** M

### E02-07 Backup diário e restauração
- **Objetivo:** garantir o RPO de 24 h independentemente do Neon.
- **Escopo:** job agendado de `pg_dump` comprimido para R2 com retenção de 30 dias; script de restauração numa branch nova; alerta se o backup falhar.
- **Entrega esperada:** restauração testada e documentada em `docs/runbook.md`.
- **Não fazer:** replicação entre regiões.
- **Depende de:** E02-01 · **RF/RNF:** RNF-11 · **Tamanho:** S

# E17 — Domínios próprios

Milestone: **M4** · Trilha: **D (Conversão e negócio)** · Área de código: `apps/web/src/routes/(painel)/dominio`, `apps/web/src/server/domains`
Referências no PRD: §10.3, D5, RF-01, RNF-42

**Objetivo:** a vitrine no endereço do próprio corretor, com SSL, sem suporte manual.
**Escopo:** cadastro do domínio via Cloudflare for SaaS, instruções e verificação de DNS, roteamento e canônico.
**Entrega esperada:** domínio de teste ligado do zero até HTTPS em < 30 min sem intervenção do admin.
**Não fazer:** vender ou registrar domínios para o cliente; e-mail no domínio do cliente.

---

### E17-01 Cadastro e verificação
- **Objetivo:** ligar o domínio com instruções claras.
- **Escopo:** tela T18: informar domínio → API Cloudflare for SaaS cria custom hostname → instruções de DNS (CNAME e TXT) com botão copiar → verificação periódica do status → e-mail quando ativo; limite de 1 domínio por organização no MVP.
- **Entrega esperada:** status visível (pendente, verificando, ativo, erro com motivo).
- **Não fazer:** domínio raiz sem `www` quando o provedor não suportar CNAME flattening (orientar a usar `www`).
- **Depende de:** E01-06 · **RF/RNF:** RF-01 · **Tamanho:** M

### E17-02 Roteamento e canônico
- **Objetivo:** um endereço oficial por vitrine.
- **Escopo:** host do domínio próprio resolve a organização (o E01-06 já consulta a tabela `domain`; mudança no middleware, se precisar, em PR `cross-epico` revisado pelo E01); quando ativo, subdomínio redireciona 301 para o domínio próprio; `canonical` e sitemap usam o domínio próprio (função do E08-03). Tiles não precisam de mudança (CORS `*`, E01-05).
- **Entrega esperada:** testes de redirecionamento e canônico.
- **Não fazer:** manter as duas versões indexáveis.
- **Depende de:** E17-01, E08-03 · **RF/RNF:** RNF-42 · **Tamanho:** S

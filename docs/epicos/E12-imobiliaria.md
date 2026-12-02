# E12 — Imobiliária (equipe e distribuição)

Milestone: **M4** · Trilha: **D (Conversão e negócio)** · Área de código: `apps/web/src/routes/(painel)/equipe`, `apps/web/src/server/team`
Referências no PRD: §2, §6.8, §7.6, D17, RF-70 a RF-74

**Objetivo:** imobiliárias trabalham em equipe com responsabilidade clara por imóvel e por lead.
**Escopo:** convites e assentos, responsável e visibilidade por papel, distribuição de leads, reatribuição ao remover corretor.
**Entrega esperada:** fluxo 7.6 completo; assentos refletidos na cobrança (E15-05).
**Não fazer:** papel "assistente" (V2); metas e comissões; parcerias entre imobiliárias (Depois).

---

### E12-01 Convites e assentos
- **Objetivo:** montar a equipe.
- **Escopo:** admin convida por e-mail via `notify.send` (tabela `invitation`, link expira em 7 dias); corretor aceita, informa CRECI-F; assento ativo = corretor ativo; mínimo de 2 assentos no plano imobiliária; remover corretor exige escolher novo responsável para os imóveis dele.
- **Entrega esperada:** testes de convite, aceite, expiração, remoção com reatribuição.
- **Não fazer:** importar equipe de outro sistema.
- **Depende de:** E09-02 · **RF/RNF:** RF-70, RF-74 · **Tamanho:** M

### E12-02 Responsável e visibilidade
- **Objetivo:** cada um vê o que deve.
- **Escopo:** campo responsável no imóvel (aparece na ficha com CRECI-F); admin vê tudo; corretor vê e edita os seus e, se o admin permitir, vê (sem editar) a carteira da imobiliária; regras aplicadas no servidor além do RLS.
- **Entrega esperada:** matriz de permissões testada.
- **Não fazer:** permissões por campo.
- **Depende de:** E12-01, E02-02 · **RF/RNF:** RF-71, RF-73 · **Tamanho:** S

### E12-03 Distribuição de leads
- **Objetivo:** lead certo para a pessoa certa, auditável.
- **Escopo:** regra por organização: responsável do imóvel (padrão) ou rodízio entre corretores selecionados; registro de quem recebeu em `lead_event`; o aviso (E11-04) vai para quem recebeu.
- **Entrega esperada:** rodízio equilibrado em teste com 30 leads.
- **Não fazer:** distribuição por desempenho.
- **Depende de:** E12-01, E11-01 · **RF/RNF:** RF-72 · **Tamanho:** S

# E09 — Autenticação, organizações e onboarding

Milestone: **M2** · Trilha: **C (Painel)** · Área de código: `apps/web/src/routes/(painel)/{entrar,cadastro,onboarding,perfil}`, layout e início do painel, `apps/web/src/server/{auth,org}`
Referências no PRD: §2, §7.3, D11, D24, RF-60, RF-61, RF-80, RNF-23

**Objetivo:** o corretor cria a conta, informa o CRECI e começa a trabalhar no mesmo dia, enquanto a validação acontece.
**Escopo:** Better Auth, organizações e papéis, onboarding, perfil e marca, PWA do painel.
**Entrega esperada:** fluxo 7.3 completo até "em validação"; após aprovação (E16-01), vitrine pública e teste de 14 dias começam.
**Não fazer:** cobrança (E15); gestão de equipe (E12); login social além do Google.

---

### E09-01 Autenticação
- **Objetivo:** entrar com segurança.
- **Escopo:** Better Auth com e-mail+senha, link mágico e Google; verificação de e-mail; recuperação de senha; sessões no Postgres com expiração; 2FA (TOTP) obrigatório para admins da plataforma e opcional para clientes; limite de tentativas.
- **Entrega esperada:** testes dos fluxos de entrada, recuperação e bloqueio por tentativas.
- **Não fazer:** SSO corporativo.
- **Depende de:** E02-01, E03-02 · **RF/RNF:** D11, RNF-23 · **Tamanho:** M

### E09-02 Organizações e papéis
- **Objetivo:** base multi-tenant do painel.
- **Escopo:** criação de organização (autônomo ou imobiliária) no cadastro; papéis owner/admin/corretor (assistente é V2); troca de organização para quem pertence a mais de uma; contexto `app.org_id` setado por requisição (E02-02).
- **Entrega esperada:** usuário em duas organizações vê só os dados da selecionada.
- **Não fazer:** convites (E12-01).
- **Depende de:** E09-01, E02-02 · **RF/RNF:** §2 · **Tamanho:** S

### E09-03 Onboarding
- **Objetivo:** conta útil em ≤ 15 min de trabalho.
- **Escopo:** passos: dados + WhatsApp com opt-in para avisos (RF-57) → CRECI (número, UF, F/J) → endereço da vitrine (slug com checagem de disponibilidade) → importar carteira (visível só quando a `feature_flag` de importação for ligada, após o E13) ou cadastrar primeiro imóvel; estado "em validação" (vitrine visível só para o dono); e-mails de aprovação/recusa (gatilho vem do E16-01).
- **Entrega esperada:** teste ponta a ponta do fluxo 7.3.
- **Não fazer:** liberar vitrine pública antes da aprovação.
- **Depende de:** E09-02 · **RF/RNF:** RF-01, RF-80, D24 · **Tamanho:** M

### E09-04 Perfil e marca
- **Objetivo:** o que aparece na vitrine sobre o corretor.
- **Escopo:** editar foto, nome, bio (≤ 280), bairros atendidos, contatos, redes, logo e nome da vitrine; prévia ao lado.
- **Entrega esperada:** alterações refletidas na vitrine em < 30 s (purge do E07-09).
- **Não fazer:** cores personalizadas (RF-61).
- **Depende de:** E09-02 · **RF/RNF:** RF-60, RF-61 · **Tamanho:** S

### E09-05 Painel instalável (PWA)
- **Objetivo:** base para notificações do navegador e uso no celular.
- **Escopo:** manifest, ícones, service worker (cache do shell do painel, sem cache de dados privados), convite de instalação discreto.
- **Entrega esperada:** painel instalável no Android (Chrome) e no iOS (Safari, adicionar à tela inicial) com manifest válido e service worker ativo, verificado manualmente e por teste automatizado do manifest.
- **Não fazer:** modo offline com edição.
- **Depende de:** E01-02 · **RF/RNF:** RF-52 · **Tamanho:** S

### E09-06 Layout do painel e início
- **Objetivo:** estrutura comum de todas as telas do painel.
- **Escopo:** navegação (Início, Imóveis, Leads, Visitas, Equipe, Importar, Domínio, Plano, Perfil, Ajuda), cabeçalho com troca de organização, layout responsivo (barra inferior no celular), tela Início (T9) com espaços para os números do E10-08 e os pendentes (imóveis a revisar, leads novos).
- **Entrega esperada:** todas as rotas do painel abrem dentro do layout; navegação por teclado.
- **Não fazer:** conteúdo das telas de outros épicos.
- **Depende de:** E09-02, E03-03 · **RF/RNF:** §8 T9 · **Tamanho:** S

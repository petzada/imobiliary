# Organizações, papéis e server functions autenticadas (E09-02)

Toda server function do painel e do admin segue o mesmo caminho: **sessão → organização →
papel → transação com RLS**. Não monte conexão, não leia cookie e não aceite `orgId` da tela.

## Como escrever uma server function

No `functions.ts` do seu domínio, troque o `fnStub` por um dos três executores de `servidor.ts`:

| Acesso no contrato | Executor            | O contexto traz                                                 |
| ------------------ | ------------------- | --------------------------------------------------------------- |
| `membro`, `gestor` | `fnDaOrganizacao`   | `orgId`, `userId`, `papel`, `statusConta`, `creciValidado`, `noBanco` |
| `usuario`          | `fnDoUsuario`       | `userId`, `sessao`, `noBanco` (só os dados da própria pessoa)   |
| `plataforma`       | `fnDaPlataforma`    | `userId`, `sessao`                                              |

```ts
export const listingsTrash = createServerFn({ method: 'POST' })
  .validator((data: FnInput<'listings.trash'>) => data)
  .handler(({ data }) =>
    fnDaOrganizacao('listings.trash', data, async ({ noBanco, orgId }, { listingId }) => {
      await noBanco((tx) =>
        tx.update(listing).set({ excluidoEm: new Date() }).where(eq(listing.id, listingId)),
      );
      // Aqui a transação já foi confirmada: publique na fila ou chame serviços externos.
      return { ok: true };
    }),
  );
```

O executor faz, nesta ordem:

1. `exigirSessao` (admin da plataforma sem 2FA não passa);
2. vínculo ativo na organização **da sessão** e o papel que o contrato pede (`gestor` = `owner`
   ou `admin`; `assistente` é V2 e não passa);
3. valida a entrada pelo contrato (`validacao`, com os campos);
4. roda o seu código;
5. valida a saída pelo contrato; erro inesperado vira `erro_interno`, sem a mensagem do banco.

## Regras

- Banco só por `noBanco(tx => …)`, usando o `tx`. Cada chamada é uma transação com
  `app.org_id`, e o vínculo é conferido de novo nela. O RLS isola; não confie em `WHERE org_id`
  vindo de fora. Ao inserir, use o `orgId` do contexto.
- Não chame rede (Asaas, R2, filas) dentro do `noBanco`.
- Regras além do papel (responsável do imóvel, visibilidade do corretor: E12-02; estado da conta
  e CRECI) são do seu domínio, com `papel`, `userId`, `statusConta` e `creciValidado`.
- `plataforma` (E16): o executor confere o admin; o banco é o login `imobiliary_admin` com
  `withAdmin`/`withSupport` (`docs/db.md`), aberto por `comBancoAdmin` (`server/admin/banco.ts`).
- A server function precisa ser referenciada por alguma tela para existir no build.
- Rota que não é server function (exportação, upload): `comAmbiente` + `exigirMembro`
  (`acesso.ts`).
- Testes: `comoMembro`/`comoUsuario` (`acesso.ts`) rodam sem o Worker, com os logins `app` e
  `auth` de um banco temporário (`test/org.test.ts`). No Worker: `test/org-server-fns.test.ts`.

## Telas

- Toda rota de `(painel)` já exige sessão e organização (`-org/guarda.ts`); a conta está em
  `Route.useRouteContext().painel`. Tela pública ou sem organização entra nas listas da guarda.
- A moldura (`(painel)/-layout`, E09-06) envolve toda rota com sessão e organização: a tela
  desenha só o próprio `<main>`, sem navegação. Item novo: `-layout/itens.ts`. Fluxo de tela
  cheia: `SEM_MOLDURA`, no mesmo arquivo. O que a rota importa fora do `component` vai para o
  pacote principal (o da vitrine): `pendingComponent`/`errorComponent` com `lazyRouteComponent`.
- `(admin)` só abre para o admin da plataforma com 2FA; para os outros é 404.
- A guarda é conforto: quem protege os dados é o executor.

## Onboarding e CRECI (E09-03)

- `org.update` é real (a logo é da E09-04). CRECI trocado, ou reenviado depois de uma recusa, apaga
  a validação e grava `org.creci_enviado` em `audit_log`: a conta volta para a fila.
- A decisão é `decidirCreci` (`creci.ts`), com o login `imobiliary_admin` e a fila `notify.send`.
  Ela já audita, libera a vitrine, começa o teste de 14 dias e publica o aviso; repetir a mesma
  decisão reenvia o aviso sem gravar de novo.
- A tela da fila (`/admin`, E16-01) decide por `decidirCreciNaFila` (`server/admin`), que leva o
  CRECI analisado: se mudou, nada é gravado. `admin.creciDecide` fica fechada (`nao_implementado`)
  até um ADR pôr o CRECI na entrada.
- Fila: `filaDoCreci` (`@imobiliary/db`): `creci_validado_em` nulo e sem recusa em aberto. A
  entrada é o último `org.creci_enviado` ou, sem ele, a criação da organização. Passado 1 dia útil
  (`prazoDoCreci`), a tela marca o atraso e o cron do apps/jobs publica `creci_atrasado`.
- Administrador: `pnpm --filter @imobiliary/web admin:criar --email … --nome …`. No primeiro acesso
  a verificação em duas etapas é obrigatória.
- Importação no onboarding: `feature_flag` `importacao` com valor `true` (a linha da organização
  vale mais que a geral).
- Segredo `IP_HASH_SALT` (32+ caracteres): sem ele os aceites não são gravados.

## Organização selecionada

- Fica em `session.activeOrganizationId`. Sessão nova nasce na organização mais antiga da pessoa;
  `criarMinhaOrganizacao` e `trocarMinhaOrganizacao` (`funcoes.ts`) mudam a seleção.
- Se o vínculo cair, as server functions recusam (`sem_permissao`); só a abertura de uma página
  escolhe outra organização.
- Depois de trocar, recarregue a página inteira (`window.location.assign`).
- A seleção é da sessão, não da aba: uma aba antiga passa a falar com a nova organização.
- As rotas `/api/auth/organization/*` do Better Auth respondem 404. Convites (E12-01) chamam
  `auth.api.*` por server functions próprias.

// Aceite do convite (E12-01): o link do e-mail (`/convite/{token}`) abre com ou sem sessão.
import { zodResolver } from '@hookform/resolvers/zod';
import { Creci, Uf } from '@imobiliary/shared/contracts';
import { Button, ErrorState, Field, Input, Select } from '@imobiliary/ui';
import { createFileRoute, Link, useRouter } from '@tanstack/react-router';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import type { ConviteVisto } from '../../../server/team/convites';
import { ConsultaDeConvite } from '../../../server/team/entradas';
import { buscarConvite } from '../../../server/team/funcoes';
import { teamAccept } from '../../../server/team/functions';
import { cabecalho } from '../-auth/cabecalho';
import { Enviar, Erro, Tela } from '../-auth/Tela';
import { textos } from '../-auth/textos';
import { textosOrg } from '../-org/textos';
import { useFuncao } from '../-org/useFuncao';
import { sair } from '../-pwa/sair';
import { textosConvite as t } from '../equipe/-textos';

export const Route = createFileRoute('/(painel)/convite/$token')({
  loader: ({ params }): Promise<ConviteVisto> | ConviteVisto =>
    ConsultaDeConvite.safeParse(params).success
      ? buscarConvite({ data: params })
      : { situacao: 'invalido' },
  // O endereço tem o segredo do convite e a página depende de quem abre.
  headers: () => ({ 'cache-control': 'no-store' }),
  head: cabecalho(t.titulo),
  errorComponent: Falha,
  component: Convite,
});

function Falha() {
  const router = useRouter();
  return (
    <Tela titulo={t.titulo}>
      <ErrorState onRetry={() => void router.invalidate()} />
    </Tela>
  );
}

function Convite() {
  const convite = Route.useLoaderData();
  const { token } = Route.useParams();

  if (convite.situacao !== 'valido') {
    return (
      <Tela titulo={convite.situacao === 'vencido' ? t.vencido : t.invalido}>
        {convite.situacao === 'vencido' && <p className="auth-aviso">{t.pecaOutro}</p>}
        <nav className="auth-links">
          <Link to="/painel">{textos.irAoPainel}</Link>
        </nav>
      </Tela>
    );
  }

  const { conta } = convite;
  return (
    <Tela titulo={t.de(convite.organizacao)}>
      <p className="auth-destaque">{t.para(convite.email)}</p>
      {!conta && (
        <>
          <Link
            to="/entrar"
            search={{ redirecionar: `/convite/${token}` }}
            className="ui-button"
            data-variant="primary"
          >
            {textos.entrar}
          </Link>
          <Link to="/cadastro" className="ui-button" data-variant="secondary">
            {textos.criarConta}
          </Link>
          <p className="auth-aviso">{t.depois}</p>
        </>
      )}
      {conta && !conta.confere && (
        <>
          <p className="auth-aviso">{t.outraConta}</p>
          <Button onClick={() => void sair()}>{textos.sair}</Button>
        </>
      )}
      {conta?.confere && <Aceitar token={token} creci={conta.creci} uf={conta.creciUf} />}
    </Tela>
  );
}

const Dados = z.object({ numero: Creci.shape.numero, uf: Uf });
const UFS = [...Uf.options].sort().map((uf) => ({ value: uf, label: uf }));

function Aceitar({ token, creci, uf }: { token: string; creci: string; uf: string }) {
  const { erro, enviando, chamar } = useFuncao();
  const { register, control, handleSubmit, formState } = useForm({
    resolver: zodResolver(Dados),
    defaultValues: { numero: creci, uf },
  });

  const aceitar = handleSubmit((dados) =>
    chamar(
      () => teamAccept({ data: { token, creci: { ...dados, tipo: 'F' } } }),
      // O aceite já seleciona a imobiliária.
      '/painel',
    ),
  );

  return (
    <form method="post" noValidate onSubmit={(e) => void aceitar(e)}>
      <Field label={t.creci} error={formState.errors.numero?.message}>
        <Input inputMode="numeric" {...register('numero')} />
      </Field>
      <Field label={t.uf} error={formState.errors.uf?.message}>
        <Controller
          control={control}
          name="uf"
          render={({ field }) => (
            <Select
              options={UFS}
              placeholder={textosOrg.escolhaUf}
              value={field.value ?? ''}
              onValueChange={field.onChange}
            />
          )}
        />
      </Field>
      {erro && <Erro>{erro}</Erro>}
      <Enviar enviando={enviando}>{t.aceitar}</Enviar>
    </form>
  );
}

import { zodResolver } from '@hookform/resolvers/zod';
import { Field, Input } from '@imobiliary/ui';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { SENHA_MINIMA } from '../../../server/auth/regras';
import { authClient, useEnvio } from '../-auth/cliente';
import { cabecalho } from '../-auth/cabecalho';
import { titulos } from '../-titulos';
import { Enviar, Erro, Tela } from '../-auth/Tela';
import { textos, validacao } from '../-auth/textos';

export const Route = createFileRoute('/(painel)/nova-senha/')({
  validateSearch: (busca: Record<string, unknown>): { token?: string; error?: string } => ({
    ...(typeof busca.token === 'string' && { token: busca.token }),
    ...(typeof busca.error === 'string' && { error: busca.error }),
  }),
  head: cabecalho(titulos.novaSenha),
  component: NovaSenha,
});

const Dados = z
  .object({
    password: z.string().min(SENHA_MINIMA, validacao.senhaCurta).max(128, validacao.senhaLonga),
    confirmacao: z.string(),
  })
  .refine((d) => d.password === d.confirmacao, {
    path: ['confirmacao'],
    error: validacao.senhasDiferentes,
  });

function NovaSenha() {
  const { token, error } = Route.useSearch();
  const { erro, enviando, enviar } = useEnvio();
  const [passo, setPasso] = useState<'dados' | 'feito' | 'vencido'>(
    token && !error ? 'dados' : 'vencido',
  );
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(Dados),
    defaultValues: { password: '', confirmacao: '' },
  });

  const salvar = handleSubmit(({ password }) =>
    enviar(
      () => authClient.resetPassword({ newPassword: password, token: token! }),
      () => setPasso('feito'),
      (falha) => {
        if (falha.code !== 'INVALID_TOKEN') return false;
        setPasso('vencido');
        return true;
      },
    ),
  );

  if (passo === 'vencido') {
    return (
      <Tela titulo={textos.linkInvalido}>
        <Link to="/recuperar-senha" className="ui-button" data-variant="primary">
          {textos.pedirNovoLink}
        </Link>
      </Tela>
    );
  }
  if (passo === 'feito') {
    return (
      <Tela titulo={textos.senhaAlterada}>
        <Link to="/entrar" className="ui-button" data-variant="primary">
          {textos.entrar}
        </Link>
      </Tela>
    );
  }
  return (
    <Tela titulo={textos.novaSenha}>
      <form method="post" noValidate onSubmit={(e) => void salvar(e)}>
        <Field label={textos.novaSenha} error={formState.errors.password?.message}>
          <Input type="password" autoComplete="new-password" {...register('password')} />
        </Field>
        <Field label={textos.repetirSenha} error={formState.errors.confirmacao?.message}>
          <Input type="password" autoComplete="new-password" {...register('confirmacao')} />
        </Field>
        {erro && <Erro>{erro}</Erro>}
        <Enviar enviando={enviando}>{textos.salvarSenha}</Enviar>
      </form>
    </Tela>
  );
}

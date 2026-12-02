import { zodResolver } from '@hookform/resolvers/zod';
import { Email } from '@imobiliary/shared/contracts';
import { Button, Field, Input } from '@imobiliary/ui';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { buscarConfigDeEntrada } from '../../../server/auth/funcoes';
import { continuarEm, DESTINOS } from '../../../server/auth/regras';
import { useCaptcha } from '../-auth/Captcha';
import { authClient, useEnvio } from '../-auth/cliente';
import { cabecalho } from '../-auth/cabecalho';
import { titulos } from '../-titulos';
import { Enviar, EntrarComGoogle, Erro, ReenviarConfirmacao, Tela } from '../-auth/Tela';
import { ERROS_DE_ENTRADA, textos, validacao } from '../-auth/textos';

export const Route = createFileRoute('/(painel)/entrar/')({
  validateSearch: (busca: Record<string, unknown>): { erro?: string; redirecionar?: string } => ({
    ...(typeof busca.erro === 'string' && { erro: busca.erro }),
    ...(typeof busca.redirecionar === 'string' && { redirecionar: busca.redirecionar }),
  }),
  loader: () => buscarConfigDeEntrada(),
  head: cabecalho(titulos.entrar),
  component: Entrar,
});

const Dados = z.object({ email: Email, password: z.string().min(1, validacao.senhaVazia) });

function Entrar() {
  const config = Route.useLoaderData();
  const { erro: motivo, redirecionar } = Route.useSearch();
  const navigate = useNavigate();
  const captcha = useCaptcha(config.turnstileSiteKey);
  const { erro, enviando, enviar } = useEnvio();
  const [passo, setPasso] = useState<'dados' | 'link' | 'confirmar'>('dados');
  const { register, handleSubmit, trigger, getValues, formState } = useForm({
    resolver: zodResolver(Dados),
    defaultValues: { email: '', password: '' },
  });
  const destino = continuarEm(redirecionar);

  const entrar = handleSubmit((dados) =>
    enviar(
      () => authClient.signIn.email(dados, captcha.opcoes()),
      (resposta) => {
        if (resposta && 'twoFactorRedirect' in resposta) {
          void navigate({ to: '/entrar/codigo', search: redirecionar ? { redirecionar } : {} });
        } else window.location.assign(destino);
      },
      (falha) => {
        if (falha.code !== 'EMAIL_NOT_VERIFIED') return false;
        setPasso('confirmar');
        return true;
      },
    ).finally(captcha.renovar),
  );

  const pedirLink = async () => {
    if (!(await trigger('email'))) return;
    await enviar(
      () =>
        authClient.signIn.magicLink(
          {
            email: getValues('email'),
            callbackURL: destino,
            errorCallbackURL: DESTINOS.linkInvalido,
          },
          captcha.opcoes(),
        ),
      () => setPasso('link'),
    ).finally(captcha.renovar);
  };

  if (passo !== 'dados') {
    return (
      <Tela titulo={textos.confiraEmail}>
        {passo === 'confirmar' ? (
          <ReenviarConfirmacao email={getValues('email')} captcha={captcha} />
        ) : (
          <p className="auth-destaque">{getValues('email')}</p>
        )}
        <Button variant="ghost" onClick={() => setPasso('dados')}>
          {textos.voltar}
        </Button>
      </Tela>
    );
  }

  const aviso = erro ?? (motivo ? ERROS_DE_ENTRADA[motivo] : undefined);
  return (
    <Tela titulo={textos.entrar}>
      <form method="post" noValidate onSubmit={(e) => void entrar(e)}>
        <Field label={textos.email} error={formState.errors.email?.message}>
          <Input type="email" autoComplete="email" {...register('email')} />
        </Field>
        <Field label={textos.senha} error={formState.errors.password?.message}>
          <Input type="password" autoComplete="current-password" {...register('password')} />
        </Field>
        {captcha.campo}
        {aviso && <Erro>{aviso}</Erro>}
        <Enviar enviando={enviando}>{textos.entrar}</Enviar>
        <Button disabled={enviando} onClick={() => void pedirLink()}>
          {textos.receberLink}
        </Button>
      </form>
      {config.google && <EntrarComGoogle destino={destino} />}
      <nav className="auth-links">
        <Link to="/recuperar-senha">{textos.esqueciSenha}</Link>
        <Link to="/cadastro">{textos.criarConta}</Link>
      </nav>
    </Tela>
  );
}

import { zodResolver } from '@hookform/resolvers/zod';
import { Email, PersonName } from '@imobiliary/shared/contracts';
import { Field, Input } from '@imobiliary/ui';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { buscarConfigDeEntrada } from '../../../server/auth/funcoes';
import { continuarEm, DESTINOS, SENHA_MINIMA } from '../../../server/auth/regras';
import { useCaptcha } from '../-auth/Captcha';
import { authClient, useEnvio } from '../-auth/cliente';
import { cabecalho } from '../-auth/cabecalho';
import { titulos } from '../-titulos';
import { Enviar, EntrarComGoogle, Erro, ReenviarConfirmacao, Tela } from '../-auth/Tela';
import { textos, validacao } from '../-auth/textos';

export const Route = createFileRoute('/(painel)/cadastro/')({
  loader: () => buscarConfigDeEntrada(),
  head: cabecalho(titulos.criarConta),
  component: Cadastro,
});

const Dados = z.object({
  name: PersonName,
  email: Email,
  password: z.string().min(SENHA_MINIMA, validacao.senhaCurta).max(128, validacao.senhaLonga),
});

function Cadastro() {
  const config = Route.useLoaderData();
  const captcha = useCaptcha(config.turnstileSiteKey);
  const { erro, enviando, enviar } = useEnvio();
  const [enviadoPara, setEnviadoPara] = useState<string>();
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(Dados),
    defaultValues: { name: '', email: '', password: '' },
  });

  const criar = handleSubmit((dados) =>
    enviar(
      () =>
        authClient.signUp.email({ ...dados, callbackURL: DESTINOS.verificado }, captcha.opcoes()),
      () => setEnviadoPara(dados.email),
    ).finally(captcha.renovar),
  );

  if (enviadoPara) {
    return (
      <Tela titulo={textos.confiraEmail}>
        <ReenviarConfirmacao email={enviadoPara} captcha={captcha} />
        <nav className="auth-links">
          <Link to="/entrar">{textos.entrar}</Link>
        </nav>
      </Tela>
    );
  }

  return (
    <Tela titulo={textos.criarConta}>
      <form method="post" noValidate onSubmit={(e) => void criar(e)}>
        <Field label={textos.nome} error={formState.errors.name?.message}>
          <Input autoComplete="name" {...register('name')} />
        </Field>
        <Field label={textos.email} error={formState.errors.email?.message}>
          <Input type="email" autoComplete="email" {...register('email')} />
        </Field>
        <Field label={textos.senha} error={formState.errors.password?.message}>
          <Input type="password" autoComplete="new-password" {...register('password')} />
        </Field>
        {captcha.campo}
        {erro && <Erro>{erro}</Erro>}
        <Enviar enviando={enviando}>{textos.criarConta}</Enviar>
      </form>
      {config.google && <EntrarComGoogle destino={continuarEm(undefined)} />}
      <nav className="auth-links">
        <Link to="/entrar">{textos.jaTenhoConta}</Link>
      </nav>
    </Tela>
  );
}

// Formulário de um campo: pede um link por e-mail (senha nova ou confirmação). A resposta é a
// mesma exista ou não a conta.
import { zodResolver } from '@hookform/resolvers/zod';
import { Email } from '@imobiliary/shared/contracts';
import { Field, Input } from '@imobiliary/ui';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { useCaptcha } from './Captcha';
import { useEnvio, type Resposta } from './cliente';
import { Enviar, Erro, Tela } from './Tela';
import { textos } from './textos';

const Dados = z.object({ email: Email });

export function PedirPorEmail({
  titulo,
  siteKey,
  pedido,
}: {
  titulo: string;
  siteKey: string | null;
  pedido: (
    email: string,
    opcoes: { headers: Record<string, string> },
  ) => Promise<Resposta<unknown>>;
}) {
  const captcha = useCaptcha(siteKey);
  const { erro, enviando, enviar } = useEnvio();
  const [enviadoPara, setEnviadoPara] = useState<string>();
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(Dados),
    defaultValues: { email: '' },
  });
  const pedir = handleSubmit(({ email }) =>
    enviar(
      () => pedido(email, captcha.opcoes()),
      () => setEnviadoPara(email),
    ).finally(captcha.renovar),
  );

  return (
    <Tela titulo={enviadoPara ? textos.confiraEmail : titulo}>
      {enviadoPara ? (
        <p className="auth-destaque">{enviadoPara}</p>
      ) : (
        <form method="post" noValidate onSubmit={(e) => void pedir(e)}>
          <Field label={textos.email} error={formState.errors.email?.message}>
            <Input type="email" autoComplete="email" {...register('email')} />
          </Field>
          {captcha.campo}
          {erro && <Erro>{erro}</Erro>}
          <Enviar enviando={enviando}>{textos.enviarLink}</Enviar>
        </form>
      )}
      <nav className="auth-links">
        <Link to="/entrar">{textos.entrar}</Link>
      </nav>
    </Tela>
  );
}

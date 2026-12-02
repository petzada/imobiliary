// Moldura das telas de entrada (T7): centralizada no desktop, tela cheia no celular.
import { Button, OfflineBanner } from '@imobiliary/ui';
import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

import { DESTINOS } from '../../../server/auth/regras';
import { authClient, useEnvio } from './cliente';
import type { useCaptcha } from './Captcha';
import { textos } from './textos';

const semAssinatura = () => () => undefined;
/** Antes da hidratação o botão fica desligado: o envio nativo recarregaria a página. */
export const useHidratado = () =>
  useSyncExternalStore(
    semAssinatura,
    () => true,
    () => false,
  );

export function Tela({ titulo, children }: { titulo: string; children?: ReactNode }) {
  const cabeca = useRef<HTMLHeadingElement>(null);
  const [inicial] = useState(titulo);
  const hidratado = useHidratado();
  // Troca de passo na mesma página: o foco vai para o novo título.
  useEffect(() => {
    if (titulo !== inicial) cabeca.current?.focus();
  }, [titulo, inicial]);

  return (
    <main className="auth" data-pronto={hidratado || undefined}>
      <OfflineBanner />
      <div className="auth-cartao">
        <Link to="/" className="auth-marca">
          {textos.marca}
        </Link>
        <h1 className="ui-text-subheading" tabIndex={-1} ref={cabeca}>
          {titulo}
        </h1>
        {children}
      </div>
    </main>
  );
}

export function Erro({ children }: { children?: string | undefined }) {
  return (
    <p className="ui-error auth-aviso" role="alert">
      {children}
    </p>
  );
}

export function Enviar({ enviando, children }: { enviando: boolean; children: string }) {
  const hidratado = useHidratado();
  return (
    <Button type="submit" variant="primary" disabled={!hidratado || enviando}>
      {enviando ? textos.aguarde : children}
    </Button>
  );
}

export function EntrarComGoogle({ destino }: { destino: string }) {
  const { erro, enviando, enviar } = useEnvio();
  const hidratado = useHidratado();
  return (
    <>
      <Button
        disabled={!hidratado || enviando}
        onClick={() =>
          void enviar(
            () =>
              authClient.signIn.social({
                provider: 'google',
                callbackURL: destino,
                errorCallbackURL: '/entrar?erro=google',
              }),
            () => undefined,
          )
        }
      >
        {textos.google}
      </Button>
      {erro && <Erro>{erro}</Erro>}
    </>
  );
}

/** Depois do cadastro (ou de entrar sem confirmar): o link já foi enviado. */
export function ReenviarConfirmacao({
  email,
  captcha,
}: {
  email: string;
  captcha: ReturnType<typeof useCaptcha>;
}) {
  const { erro, enviando, enviar } = useEnvio();
  const [reenviado, setReenviado] = useState(false);
  return (
    <>
      <p className="auth-destaque">{email}</p>
      {captcha.campo}
      <Button
        disabled={enviando}
        onClick={() => {
          setReenviado(false);
          void enviar(
            () =>
              authClient.sendVerificationEmail(
                { email, callbackURL: DESTINOS.verificado },
                captcha.opcoes(),
              ),
            () => setReenviado(true),
          ).finally(captcha.renovar);
        }}
      >
        {enviando ? textos.aguarde : textos.reenviar}
      </Button>
      <p className="auth-aviso" role="status">
        {reenviado ? textos.reenviado : ''}
      </p>
      {erro && <Erro>{erro}</Erro>}
    </>
  );
}

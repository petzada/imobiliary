// Destino do link de confirmação; com link vencido, pede outro.
import { createFileRoute, Link } from '@tanstack/react-router';

import { buscarConfigDeEntrada } from '../../../server/auth/funcoes';
import { DESTINOS } from '../../../server/auth/regras';
import { authClient } from '../-auth/cliente';
import { PedirPorEmail } from '../-auth/PedirPorEmail';
import { cabecalho } from '../-auth/cabecalho';
import { titulos } from '../-titulos';
import { Tela } from '../-auth/Tela';
import { textos } from '../-auth/textos';

export const Route = createFileRoute('/(painel)/verificar-email/')({
  // O roteador lê `?confirmado=1` como número.
  validateSearch: (busca: Record<string, unknown>): { confirmado?: number; error?: string } => ({
    ...(Number(busca.confirmado) === 1 && { confirmado: 1 }),
    ...(typeof busca.error === 'string' && { error: busca.error }),
  }),
  loader: () => buscarConfigDeEntrada(),
  head: cabecalho(titulos.confirmarEmail),
  component: VerificarEmail,
});

function VerificarEmail() {
  const { turnstileSiteKey } = Route.useLoaderData();
  const { confirmado, error } = Route.useSearch();

  if (confirmado && !error) {
    return (
      <Tela titulo={textos.emailConfirmado}>
        <Link to="/entrar" className="ui-button" data-variant="primary">
          {textos.entrar}
        </Link>
      </Tela>
    );
  }
  return (
    <PedirPorEmail
      titulo={error ? textos.linkInvalido : textos.confirmarEmail}
      siteKey={turnstileSiteKey}
      pedido={(email, opcoes) =>
        authClient.sendVerificationEmail({ email, callbackURL: DESTINOS.verificado }, opcoes)
      }
    />
  );
}

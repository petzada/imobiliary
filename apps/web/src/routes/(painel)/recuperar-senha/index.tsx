import { createFileRoute } from '@tanstack/react-router';

import { buscarConfigDeEntrada } from '../../../server/auth/funcoes';
import { DESTINOS } from '../../../server/auth/regras';
import { authClient } from '../-auth/cliente';
import { PedirPorEmail } from '../-auth/PedirPorEmail';
import { cabecalho } from '../-auth/cabecalho';
import { titulos } from '../-titulos';
import { textos } from '../-auth/textos';

export const Route = createFileRoute('/(painel)/recuperar-senha/')({
  loader: () => buscarConfigDeEntrada(),
  head: cabecalho(titulos.recuperarSenha),
  component: RecuperarSenha,
});

function RecuperarSenha() {
  const { turnstileSiteKey } = Route.useLoaderData();
  return (
    <PedirPorEmail
      titulo={textos.recuperarSenha}
      siteKey={turnstileSiteKey}
      pedido={(email, opcoes) =>
        authClient.requestPasswordReset({ email, redirectTo: DESTINOS.novaSenha }, opcoes)
      }
    />
  );
}

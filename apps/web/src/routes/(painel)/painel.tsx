// Início provisório: mostra a organização selecionada. Layout e números são da E09-06.
import { createFileRoute, Link } from '@tanstack/react-router';

import { cabecalho } from './-auth/cabecalho';
import { titulosOrg } from './-titulos';
import { useHidratado } from './-auth/Tela';
import { SeletorDeOrganizacao } from './-org/SeletorDeOrganizacao';
import { textosOrg } from './-org/textos';

export const Route = createFileRoute('/(painel)/painel')({
  loader: async () => (await import('../../server/org/functions')).orgGet({ data: {} }),
  head: cabecalho(titulosOrg.inicio),
  component: Inicio,
});

function Inicio() {
  const { organizacao, vitrineUrl, membros } = Route.useLoaderData();
  const { painel } = Route.useRouteContext();
  const hidratado = useHidratado();

  return (
    <main className="auth" data-ok="painel" data-pronto={hidratado || undefined}>
      <div className="auth-cartao">
        <h1 className="ui-text-subheading auth-destaque">{organizacao.nomeVitrine}</h1>
        <p className="auth-destaque">{new URL(vitrineUrl).host}</p>
        {painel && <SeletorDeOrganizacao {...painel} />}
        <ul className="auth-pessoas">
          {membros.map((m) => (
            <li key={m.vinculo.userId}>{m.nome}</li>
          ))}
        </ul>
        <nav className="auth-links">
          <Link to="/cadastro/organizacao">{textosOrg.novaOrganizacao}</Link>
          <Link to="/entrar/duas-etapas">Segurança</Link>
        </nav>
      </div>
    </main>
  );
}

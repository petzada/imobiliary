// `GET /api/v1/listings/available/{token}` (RF-45): a página do link de um clique, sem login. O
// GET só mostra; a confirmação é o POST do botão. HTML puro, sem JavaScript.
// O token vale como senha: a página não é guardada nem indexada e não vaza no `Referer`.
import '@tanstack/react-start/server-only';
import { createDatabase } from '@imobiliary/db';
import { LINK_SECRET_MIN_LENGTH, caminhoDoLink } from '@imobiliary/shared/lifecycle';
import { env } from 'cloudflare:workers';
import { Pool } from 'pg';
import { renderToStaticMarkup } from 'react-dom/server';

import { cabecalhoImoveis } from '../../routes/(painel)/imoveis/-lista/cabecalho';
import { usarLink, type RespostaDoLink, type SituacaoDoLink } from './disponibilidade';
import { avisarMudanca } from './eventos';

type Estado = SituacaoDoLink | 'indisponivel';

const PAGINAS: Record<Estado, { titulo: string; status: number; acao: string }> = {
  pendente: { titulo: 'Ainda está disponível?', status: 200, acao: 'Abrir meus imóveis' },
  confirmado: { titulo: 'Disponibilidade confirmada', status: 200, acao: 'Abrir meus imóveis' },
  pausado: { titulo: 'Anúncio pausado', status: 200, acao: 'Reativar no painel' },
  fora_do_ar: { titulo: 'Anúncio fora do ar', status: 200, acao: 'Abrir meus imóveis' },
  expirado: { titulo: 'Link expirado', status: 410, acao: 'Confirmar no painel' },
  invalido: { titulo: 'Link inválido', status: 404, acao: 'Abrir meus imóveis' },
  indisponivel: { titulo: 'Serviço indisponível', status: 503, acao: 'Abrir meus imóveis' },
};

const HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex',
  // O botão não pode ser clicado através de outra página.
  'content-security-policy': "frame-ancestors 'none'",
};

function pagina(estado: Estado, imovel?: RespostaDoLink['imovel'], status?: number): Response {
  const { titulo, acao, ...padrao } = PAGINAS[estado];
  const html = renderToStaticMarkup(
    <html lang="pt-BR">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="robots" content="noindex" />
        <title>{`${titulo} · Imobiliary`}</title>
        {cabecalhoImoveis().links.map((link) => (
          <link key={link.href} {...link} />
        ))}
      </head>
      <body>
        <main className="disponivel" data-ok="listings/available" data-situacao={estado}>
          <h1 className="ui-text-subheading">{titulo}</h1>
          {imovel && (
            <p className="disponivel-imovel">
              {imovel.titulo?.trim() || `Imóvel ${imovel.codigo}`}
            </p>
          )}
          {estado === 'pendente' && (
            // Sem `action`: o formulário volta para o mesmo endereço.
            <form method="post">
              <button type="submit" className="ui-button" data-variant="primary">
                Sim, está disponível
              </button>
            </form>
          )}
          <a className="ui-button" href="/imoveis">
            {acao}
          </a>
        </main>
      </body>
    </html>,
  );
  return new Response(`<!doctype html>${html}`, {
    status: status ?? padrao.status,
    headers: HEADERS,
  });
}

async function consultar(token: string, confirmar: boolean): Promise<RespostaDoLink | null> {
  const segredo = (env as { LINK_SECRET?: string }).LINK_SECRET;
  if (!segredo || segredo.length < LINK_SECRET_MIN_LENGTH) return null;
  // Login do papel da aplicação (RLS), uma conexão por requisição.
  const pool = new Pool({ connectionString: env.HYPERDRIVE.connectionString, max: 1 });
  pool.on('error', () => undefined);
  try {
    return await usarLink(createDatabase(pool), segredo, token, { confirmar });
  } finally {
    await pool.end();
  }
}

interface Requisicao {
  params: { tokenAssinado: string };
}

export async function abrirLink({ params }: Requisicao): Promise<Response> {
  const resposta = await consultar(params.tokenAssinado, false);
  return resposta ? pagina(resposta.situacao, resposta.imovel) : pagina('indisponivel');
}

export async function confirmarPeloLink({ params }: Requisicao): Promise<Response> {
  const resposta = await consultar(params.tokenAssinado, true);
  if (!resposta) return pagina('indisponivel');
  const { situacao, imovel, mudou } = resposta;
  if (mudou) await avisarMudanca(mudou.orgId, [mudou.listingId]);
  // Redireciona para o GET: recarregar a página não reenvia o formulário.
  if (situacao === 'confirmado') {
    const destino = caminhoDoLink(params.tokenAssinado);
    return new Response(null, { status: 303, headers: { ...HEADERS, location: destino } });
  }
  const recusado = situacao === 'pausado' || situacao === 'fora_do_ar';
  return pagina(situacao, imovel, recusado ? 409 : undefined);
}

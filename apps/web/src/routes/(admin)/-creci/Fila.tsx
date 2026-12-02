// Fila de validação do CRECI (T19, RF-90): o que foi informado, a busca pública da UF e as duas
// decisões. A mais antiga vem primeiro.
import { formatCreci, formatDateTime } from '@imobiliary/shared/format';
import {
  alertIcon,
  Button,
  Card,
  checkIcon,
  EmptyState,
  externalLinkIcon,
  Icon,
  OfflineBanner,
} from '@imobiliary/ui';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { useRef, useState } from 'react';

import { useHidratado } from '../../(painel)/-auth/Tela';
import { sair } from '../../(painel)/-pwa/sair';
import { Decisao, type Fim, type Item, type Tipo } from './Decisao';
import { textosDaFila as t } from './textos';

const Route = getRouteApi('/(admin)/admin/');

export function Fila() {
  const { itens, total, pagina, porPagina } = Route.useLoaderData();
  const navigate = Route.useNavigate();
  const router = useRouter();
  const hidratado = useHidratado();
  const titulo = useRef<HTMLHeadingElement>(null);
  const [aberta, setAberta] = useState<{ item: Item; tipo: Tipo }>();
  const [aviso, setAviso] = useState('');
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const irPara = (n: number) => void navigate({ search: n > 1 ? { pagina: n } : {} });

  async function fechar(fim: Fim) {
    setAberta(undefined);
    if (fim === 'desistiu') return;
    setAviso(fim === 'rever' ? '' : fim.aviso);
    await router.invalidate();
    // O botão que abriu a decisão pode ter saído da fila.
    titulo.current?.focus();
  }

  return (
    <main className="admin" data-ok="admin" data-pronto={hidratado || undefined}>
      <OfflineBanner />
      <header className="admin-topo">
        <span className="admin-marca">{t.marca}</span>
        <Button variant="ghost" disabled={!hidratado} onClick={() => void sair()}>
          {t.sair}
        </Button>
      </header>
      <h1 className="ui-text-heading-sm" tabIndex={-1} ref={titulo}>
        {t.titulo}
      </h1>
      <p className="admin-aviso" role="status">
        {aviso}
      </p>
      {total > 0 && <p className="admin-contagem ui-text-secondary ui-num">{t.naFila(total)}</p>}
      {itens.some((item) => item.atrasado) && (
        <p className="admin-alerta" role="alert">
          <Icon icon={alertIcon} />
          {t.prazoEstourado}
        </p>
      )}
      {itens.length === 0 ? (
        <EmptyState
          icon={checkIcon}
          title={total === 0 ? t.vazia : t.semNada}
          action={
            total === 0
              ? { label: t.atualizar, onClick: () => void router.invalidate() }
              : { label: t.voltarAoInicio, onClick: () => irPara(1) }
          }
        />
      ) : (
        <ul className="admin-fila">
          {itens.map((item) => (
            <li key={item.orgId}>
              <Card className="admin-item">
                <div className="admin-item-topo">
                  <h2 className="ui-text-body-lg">{item.nome}</h2>
                  {item.atrasado && <span className="admin-selo">{t.atrasado}</span>}
                </div>
                <dl className="admin-dados">
                  <div>
                    <dt>{t.creci}</dt>
                    <dd className="ui-num">{formatCreci(item.creci)}</dd>
                  </div>
                  <div>
                    <dt>{t.conta}</dt>
                    <dd>{t.tipos[item.tipo]}</dd>
                  </div>
                  <div>
                    <dt>{t.enviado}</dt>
                    <dd className="ui-num">{formatDateTime(item.solicitadoEm)}</dd>
                  </div>
                </dl>
                <a
                  className="ui-button admin-busca"
                  data-variant="secondary"
                  href={item.buscaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t.buscar(item.creci.uf)}
                  <Icon icon={externalLinkIcon} size="sm" />
                  <span className="ui-visually-hidden">{t.novaAba}</span>
                </a>
                <div className="admin-acoes">
                  <Button
                    disabled={!hidratado}
                    onClick={() => setAberta({ item, tipo: 'aprovado' })}
                  >
                    {t.aprovar}
                  </Button>
                  <Button
                    disabled={!hidratado}
                    onClick={() => setAberta({ item, tipo: 'recusado' })}
                  >
                    {t.recusar}
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {paginas > 1 && (
        <nav className="admin-paginas" aria-label={t.paginas}>
          <Button disabled={pagina <= 1} onClick={() => irPara(pagina - 1)}>
            {t.anterior}
          </Button>
          <span className="ui-num">{t.pagina(pagina, paginas)}</span>
          <Button disabled={pagina >= paginas} onClick={() => irPara(pagina + 1)}>
            {t.proxima}
          </Button>
        </nav>
      )}
      {aberta && <Decisao {...aberta} aoFechar={(fim) => void fechar(fim)} />}
    </main>
  );
}

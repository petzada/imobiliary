// Início do painel (T9): organização, pendentes e o lugar dos números (E10-08), com os estados
// carregando, vazio e erro.
import {
  chevronRightIcon,
  EmptyState,
  ErrorState,
  externalLinkIcon,
  Icon,
  infoIcon,
  plusIcon,
  Skeleton,
} from '@imobiliary/ui';
import { getRouteApi, Link, useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { useHidratado } from '../-auth/Tela';
import { NesteAparelho } from '../-pwa/NesteAparelho';
import { textosPainel as t } from './textos';

const Route = getRouteApi('/(painel)/painel');

/** O que a E10-08 entrega. Sem isso, o início mostra os atalhos e o estado vazio. */
interface NumerosDoInicio {
  aRevisar: number;
  leadsNovos: number;
  ultimos30Dias: { rotulo: string; valor: number }[];
}

interface Pronto {
  vitrineUrl: string;
  /** Situação do CRECI enquanto não aprovado. */
  creci: { estado: string } | null;
}

function Quadro({ pronto, children }: { pronto?: Pronto; children: ReactNode }) {
  const { org, painel } = Route.useRouteContext();
  const hidratado = useHidratado();
  return (
    <main
      className="inicio"
      data-ok={pronto ? 'painel' : undefined}
      data-pronto={hidratado || undefined}
    >
      <header className="inicio-topo">
        <div>
          <h1 className="ui-text-heading-sm">{painel?.atual?.nome}</h1>
          {pronto && (
            <a className="inicio-vitrine" href={pronto.vitrineUrl}>
              {new URL(pronto.vitrineUrl).host}
              <Icon icon={externalLinkIcon} size="sm" />
            </a>
          )}
        </div>
        {/* O cadastro é da E10; por ora o atalho leva à lista. */}
        <Link to="/imoveis" className="ui-button inicio-acao" data-variant="primary">
          <Icon icon={plusIcon} />
          {t.cadastrar}
        </Link>
      </header>
      {pronto?.creci && (
        <Link to="/onboarding" className="inicio-cartao">
          {pronto.creci.estado === 'recusado' ? t.creciRecusado : t.creciEmValidacao}
          <Icon icon={chevronRightIcon} />
        </Link>
      )}
      {children}
      {/* Na vitrine não há app instalável nem service worker. */}
      {pronto && !org && <NesteAparelho />}
    </main>
  );
}

function Secao({ id, titulo, children }: { id: string; titulo: string; children: ReactNode }) {
  return (
    <section className="inicio-secao" aria-labelledby={id}>
      <h2 id={id} className="ui-text-caption">
        {titulo}
      </h2>
      {children}
    </section>
  );
}

function Resumo({ numeros }: { numeros?: NumerosDoInicio }) {
  const pendentes = [
    { to: '/imoveis', rotulo: t.aRevisar, valor: numeros?.aRevisar },
    { to: '/leads', rotulo: t.leadsNovos, valor: numeros?.leadsNovos },
  ] as const;
  return (
    <>
      <Secao id="inicio-pendentes" titulo={t.pendentes}>
        <ul className="inicio-grade">
          {pendentes.map((p) => (
            <li key={p.to}>
              <Link to={p.to} className="inicio-cartao">
                {p.valor !== undefined && <span className="ui-num inicio-valor">{p.valor}</span>}
                {p.rotulo}
                <Icon icon={chevronRightIcon} />
              </Link>
            </li>
          ))}
        </ul>
      </Secao>
      <Secao id="inicio-numeros" titulo={t.numeros}>
        {numeros?.ultimos30Dias.length ? (
          <dl className="inicio-grade">
            {numeros.ultimos30Dias.map((n) => (
              <div key={n.rotulo} className="inicio-cartao inicio-numero">
                <dt>{n.rotulo}</dt>
                <dd className="ui-num inicio-valor">{n.valor}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <div className="inicio-vazio">
            <EmptyState icon={infoIcon} title={t.semNumeros} headingLevel={3} />
          </div>
        )}
      </Secao>
    </>
  );
}

export function Inicio() {
  const { vitrineUrl, creci } = Route.useLoaderData();
  return (
    <Quadro pronto={{ vitrineUrl, creci }}>
      <Resumo />
    </Quadro>
  );
}

export function Carregando() {
  return (
    <Quadro>
      <div className="inicio-carregando" aria-busy="true">
        <span className="ui-visually-hidden" role="status">
          {t.carregando}
        </span>
        <Skeleton shape="block" width="100%" height={72} />
        <Skeleton shape="block" width="100%" height={72} />
        <Skeleton shape="block" width="100%" height={160} />
      </div>
    </Quadro>
  );
}

export function Falha() {
  const router = useRouter();
  return (
    <Quadro>
      <ErrorState onRetry={() => void router.invalidate()} />
    </Quadro>
  );
}

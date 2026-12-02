// Depois dos passos: em validação, recusado ou liberado. O bloqueio da vitrine pública é do
// banco (a view só publica com CRECI validado) e as telas dela são da E07-11.
import { formatDate } from '@imobiliary/shared/format';
import { Card } from '@imobiliary/ui';
import { Link } from '@tanstack/react-router';

import type { EstadoDoOnboarding } from '../../../../server/org/onboarding';
import { Tela } from '../../-auth/Tela';
import { textosOnboarding as t } from '../-textos';

const TITULOS = { em_validacao: t.emValidacao, recusado: t.recusado, aprovado: t.liberada };

export function Situacao({ estado }: { estado: EstadoDoOnboarding }) {
  const { situacao, testeTerminaEm, gestor } = estado;
  const host = `${estado.slug}.${estado.dominioBase}`;
  const corrigir = situacao.estado === 'recusado' && gestor;

  return (
    <Tela titulo={TITULOS[situacao.estado]}>
      {situacao.estado === 'recusado' ? (
        <p className="onboarding-recusa">{situacao.motivo}</p>
      ) : (
        <Card className="onboarding-vitrine">
          {situacao.estado === 'aprovado' ? (
            <a href={`https://${host}`}>{host}</a>
          ) : (
            <>
              <span>{host}</span>
              <span className="ui-text-secondary">{t.naoPublica}</span>
              <span className="ui-text-secondary">{t.prazo}</span>
            </>
          )}
          {situacao.estado === 'aprovado' && testeTerminaEm && (
            <span className="ui-text-secondary">{t.testeAte(formatDate(testeTerminaEm))}</span>
          )}
        </Card>
      )}
      <div className="onboarding-acoes">
        {corrigir && (
          <Link
            to="/onboarding"
            search={{ passo: 'creci' }}
            className="ui-button"
            data-variant="primary"
          >
            {t.corrigir}
          </Link>
        )}
        <Link to="/painel" className="ui-button" data-variant={corrigir ? 'secondary' : 'primary'}>
          {t.irAoPainel}
        </Link>
      </div>
    </Tela>
  );
}

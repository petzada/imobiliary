// Moldura de um passo: progresso, título, conteúdo e o caminho de volta.
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { Tela } from '../../-auth/Tela';
import type { Passo as NomeDoPasso } from '../-rota';
import { textosOnboarding as t } from './textos';
import type { PropsDoPasso } from './Onboarding';

type Props = Pick<PropsDoPasso, 'progresso' | 'anterior'> & {
  titulo: string;
  children: ReactNode;
};

export function Passo({ titulo, progresso, anterior, children }: Props) {
  const { atual, total } = progresso;
  return (
    <Tela titulo={titulo}>
      <progress
        className="onboarding-progresso"
        max={total}
        value={atual}
        aria-label={t.passo(atual, total)}
      />
      {children}
      {anterior && <Voltar passo={anterior} />}
    </Tela>
  );
}

function Voltar({ passo }: { passo: NomeDoPasso }) {
  return (
    <nav className="auth-links">
      <Link to="/onboarding" search={{ passo }}>
        {t.voltar}
      </Link>
    </nav>
  );
}

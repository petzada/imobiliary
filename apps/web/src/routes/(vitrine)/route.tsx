import { createFileRoute, Outlet } from '@tanstack/react-router';
import { useEffect } from 'react';
import { trackVitrineView } from '../../features/vitrine/events';

// Layout da vitrine (E07). O bloqueio por estado da conta (E07-11) entra aqui.
export const Route = createFileRoute('/(vitrine)')({ component: VitrineLayout });

function VitrineLayout() {
  useEffect(trackVitrineView, []);
  return <Outlet />;
}

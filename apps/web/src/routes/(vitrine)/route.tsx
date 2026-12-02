import { createFileRoute, Outlet } from '@tanstack/react-router';

// Layout da vitrine (E07). O bloqueio por estado da conta (E07-11) entra aqui.
export const Route = createFileRoute('/(vitrine)')({ component: Outlet });

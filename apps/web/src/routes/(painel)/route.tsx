import { createFileRoute, Outlet } from '@tanstack/react-router';

// Layout do painel (E09): navegação e guarda de sessão entram aqui.
export const Route = createFileRoute('/(painel)')({ component: Outlet });

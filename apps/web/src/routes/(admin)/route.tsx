import { createFileRoute, Outlet } from '@tanstack/react-router';

// Layout do admin da plataforma (E16). Guarda das telas em `(painel)/-org/guarda-admin.ts`.
export const Route = createFileRoute('/(admin)')({
  beforeLoad: async ({ location }) =>
    (await import('../(painel)/-org/guarda-admin')).guardarAdmin(location),
  component: Outlet,
});

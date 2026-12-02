import { createFileRoute, Outlet } from '@tanstack/react-router';

// Layout do site de vendas (E19; páginas legais: E18).
export const Route = createFileRoute('/(site)')({ component: Outlet });

import { createFileRoute, Outlet } from '@tanstack/react-router';

// Layout do admin da plataforma (E16).
export const Route = createFileRoute('/(admin)')({ component: Outlet });

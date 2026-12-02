import '@tanstack/react-start/server-only';
import { ApiException } from '@imobiliary/shared/contracts';
import { env } from 'cloudflare:workers';

/** Stubs não checam sessão, Turnstile nem segredo: valem só com `STUBS=demo` (dev e preview). */
export const stubsEnabled = (): boolean => (env as { STUBS?: string }).STUBS === 'demo';

export function requireStubs(): void {
  if (!stubsEnabled()) throw new ApiException('nao_implementado');
}

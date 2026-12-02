// Middleware global (E01-06): toda requisição que chega a uma rota ou server function sabe de qual
// organização é. Este arquivo entra no cliente sem o `.server()`: use o resto só dentro dele.
import { log } from '@imobiliary/observability';
import { createMiddleware } from '@tanstack/react-start';
import { env } from 'cloudflare:workers';
import { captureError } from '../observability/report';
import { refuse } from '../refuse';
import { stubsEnabled } from '../stubs/gate';
import { withDemoOrgs } from '../stubs/tenant';
import { databaseDirectory } from './directory';
import { resolveTenant, type TenantContext } from './resolve';

export const tenantMiddleware = createMiddleware().server(async ({ next, request, pathname }) => {
  const pass = (context: TenantContext) => next({ context });
  // O monitoramento (E01-07) chega por qualquer host e não depende do banco.
  if (pathname === '/api/health') return pass({ org: null, host: '', cacheKey: '' });

  const database = databaseDirectory(env.HYPERDRIVE.connectionString);
  const result = await resolveTenant(request, stubsEnabled() ? withDemoOrgs(database) : database);
  if (result.status === 'ok') return pass(result.context);
  if (result.status === 'desconhecido') return refuse('nao_encontrado', pathname);
  // Só o tipo do erro no log: a mensagem do `pg` pode trazer a string de conexão.
  const error = result.error instanceof Error ? result.error.name : typeof result.error;
  log.error({ outcome: 'tenant-lookup-failed', error });
  // A organização ainda não é conhecida: o host é o contexto.
  captureError(result.error, { origem: 'tenant', host: new URL(request.url).hostname });
  return refuse('servico_indisponivel', pathname);
});

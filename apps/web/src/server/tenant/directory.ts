// Onde o middleware pergunta qual organização atende um host. A conexão é a do Hyperdrive: o
// papel do banco vem do login dela, nunca do código.
import '@tanstack/react-start/server-only';
import * as database from '@imobiliary/db';
import type { AccountStatus } from '@imobiliary/shared/contracts';
import { Client } from 'pg';

/** Mesmo formato do `HostOrg` da E02-02. */
export interface HostOrg {
  orgId: string;
  slug: string;
  statusConta: AccountStatus;
  creciValidado: boolean;
}

export interface HostDirectory {
  /** `host` já normalizado; `baseDomain` é o domínio das vitrines. `null` = desconhecido. */
  resolve(host: string, baseDomain: string): Promise<HostOrg | null>;
}

type ResolveHost = (
  db: database.Database,
  host: string,
  baseDomain: string,
) => Promise<HostOrg | null>;

// E02-02: assim que o `@imobiliary/db` deste épico exportar `resolveHost`, é ele que consulta
// (`app.org_por_host`, com RLS, e recusa conexão que não seja do papel da aplicação). Depois
// disso, `directQuery` e esta checagem saem.
const rlsResolve = (database as unknown as Record<string, ResolveHost | undefined>).resolveHost;

/** Provisório: a regra de `app.org_por_host` em consulta direta, para o esquema sem RLS. */
async function directQuery(client: Client, host: string, baseDomain: string) {
  const suffix = `.${baseDomain}`;
  const subdomain = host.endsWith(suffix);
  const { rows } = await client.query<HostOrg>(
    `SELECT o.id AS "orgId", o.slug, o.status_conta AS "statusConta",
            o.creci_validado_em IS NOT NULL AS "creciValidado"
       FROM organization o
      WHERE ${
        subdomain
          ? 'o.slug = $1'
          : `o.id = (SELECT d.org_id FROM domain d
                      WHERE d.host = $1 AND d.tipo = 'proprio' AND d.status_ssl = 'ativo')`
      }`,
    [subdomain ? host.slice(0, -suffix.length) : host],
  );
  return rows[0] ?? null;
}

export function databaseDirectory(connectionString: string): HostDirectory {
  return {
    async resolve(host, baseDomain) {
      const client = new Client({
        connectionString,
        connectionTimeoutMillis: 10_000,
        query_timeout: 10_000,
      });
      await client.connect();
      try {
        return rlsResolve
          ? await rlsResolve(database.createDatabase(client), host, baseDomain)
          : await directQuery(client, host, baseDomain);
      } finally {
        await client.end();
      }
    },
  };
}

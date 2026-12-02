// Onde o middleware pergunta qual organização atende um host. A conexão é a do Hyperdrive: o
// papel do banco vem do login dela, nunca do código. A consulta é a da E02-02 (`resolveHost`:
// `app.org_por_host` com RLS), que recusa conexão que não seja do papel da aplicação.
import '@tanstack/react-start/server-only';
import { createDatabase, type HostOrg, resolveHost } from '@imobiliary/db';
import { Client } from 'pg';

export type { HostOrg };

export interface HostDirectory {
  /** `host` já normalizado; `baseDomain` é o domínio das vitrines. `null` = desconhecido. */
  resolve(host: string, baseDomain: string): Promise<HostOrg | null>;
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
        return await resolveHost(createDatabase(client), host, baseDomain);
      } finally {
        await client.end();
      }
    },
  };
}

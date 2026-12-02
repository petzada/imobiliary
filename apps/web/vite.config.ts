import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { cloudflare } from '@cloudflare/vite-plugin';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { applyLocalEnv, HYPERDRIVE_VAR } from '../../scripts/local-env.mjs';

// Ambiente do wrangler.jsonc usado por dev, preview e build.
process.env.CLOUDFLARE_ENV ??= 'dev';

/** Com o RLS (E02-02), o app conecta com o login do papel da aplicação, nunca como dono. */
function applyAppLogin() {
  const file = join(import.meta.dirname, '../../.dev.vars');
  const url =
    process.env.DATABASE_APP_URL ??
    (existsSync(file) ? parseEnv(readFileSync(file, 'utf8')).DATABASE_APP_URL : undefined);
  if (url) process.env[HYPERDRIVE_VAR] ??= url;
}

export default defineConfig(({ command }) => {
  // Só nos servidores locais: a string do banco não pode ir parar no dist.
  if (command === 'serve') {
    applyAppLogin();
    applyLocalEnv();
  }
  return {
    plugins: [
      // O plugin do Cloudflare vem antes do Start.
      cloudflare({ viteEnvironment: { name: 'ssr' }, inspectorPort: false }),
      tanstackStart(),
      react(),
    ],
  };
});

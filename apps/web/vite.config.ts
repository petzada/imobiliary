import { cloudflare } from '@cloudflare/vite-plugin';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { applyLocalEnv } from '../../scripts/local-env.mjs';
import { aplicarLogins, varsLocais } from './src/server/auth/vars-locais.mjs';
import { rpcSobDemanda } from './vite.rpc-sob-demanda';

// Ambiente do wrangler.jsonc usado por dev, preview e build.
process.env.CLOUDFLARE_ENV ??= 'dev';

export default defineConfig(({ command }) => {
  // Só nos servidores locais: a string do banco não pode ir parar no dist.
  if (command === 'serve') {
    // Com o RLS (E02-02), o app conecta com os logins dos papéis, nunca como dono.
    aplicarLogins();
    applyLocalEnv();
  }
  return {
    plugins: [
      // O plugin do Cloudflare vem antes do Start.
      cloudflare({
        viteEnvironment: { name: 'ssr' },
        inspectorPort: false,
        // Variáveis de autenticação do `.dev.vars`; pelo mesmo motivo, fora do build.
        ...(command === 'serve' && { config: { vars: varsLocais() } }),
      }),
      tanstackStart(),
      react(),
      rpcSobDemanda(),
    ],
  };
});

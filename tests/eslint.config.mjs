import { globalIgnores } from 'eslint/config';
import globals from 'globals';
import base from '../eslint.config.mjs';

// Os testes rodam código no Node e dentro da página (coletor e `page.evaluate`).
export default [
  ...base,
  // Relatórios do Playwright e do Lighthouse trazem JavaScript pronto.
  globalIgnores(['resultados/**', '.lighthouseci/**']),
  {
    files: ['lab/**/*.{js,mjs}', 'mapa/**/*.mjs', 'legal/coletor.js'],
    languageOptions: { globals: globals.browser },
  },
];

import globals from 'globals';
import base from '../eslint.config.mjs';

// Os testes rodam código no Node e dentro da página (coletor e `page.evaluate`).
export default [
  ...base,
  { files: ['lab/**/*.{js,mjs}'], languageOptions: { globals: globals.browser } },
];

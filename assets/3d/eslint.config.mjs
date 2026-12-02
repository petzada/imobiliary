import globals from 'globals';
import base from '../../eslint.config.mjs';

export default [
  ...base,
  { files: ['visualizador/**/*.js'], languageOptions: { globals: globals.browser } },
];

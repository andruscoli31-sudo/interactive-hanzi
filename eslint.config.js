import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: ['node_modules/**', 'dist/**', 'www/**', 'android/**', 'dist-apk/**', 'src/vendor/**'],
  },
  js.configs.recommended,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  { files: ['sw.js'], languageOptions: { globals: globals.serviceworker } },
];

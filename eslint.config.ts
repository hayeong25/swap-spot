import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypeScript from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTypeScript,
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error', { selector: "Identifier[name='useEffect']", message: 'Do not use this lifecycle hook in application code.' }],
    },
  },
  globalIgnores(['.agents/**', '.next/**', 'playwright-report/**', 'test-results/**', 'next-env.d.ts']),
]);

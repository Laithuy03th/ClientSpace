import next from 'eslint-config-next/core-web-vitals';
import ts from 'eslint-config-next/typescript';
const config = [
  { ignores: ['.next/**', '.next-*/**', 'node_modules/**', '.data/**', 'next-env.d.ts', 'artifacts/**', 'backups/**'] },
  ...next, ...ts,
  { rules: {
    '@typescript-eslint/no-explicit-any': 'off',
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
    // Private media is served by an authorised, non-cacheable endpoint; next/image would re-cache it publicly.
    '@next/next/no-img-element': 'off',
  } },
];
export default config;

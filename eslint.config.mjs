import next from 'eslint-config-next/core-web-vitals';
import ts from 'eslint-config-next/typescript';
const config = [
  { ignores: ['.next/**', '.next-*/**', 'node_modules/**', '.data/**', 'next-env.d.ts', 'artifacts/**', 'backups/**', 'public/*.min.mjs'] },
  ...next, ...ts,
  { rules: {
    '@typescript-eslint/no-explicit-any': 'off',
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
    // Effects here mirror external state (sessionStorage, URL, polled server data, time) into React on purpose.
    'react-hooks/set-state-in-effect': 'off',
    'react-hooks/preserve-manual-memoization': 'off',
    // Private media is served by an authorised, non-cacheable endpoint; next/image would re-cache it publicly.
    '@next/next/no-img-element': 'off',
  } },
  // Server Components render once per request, so reading the clock there is not impure in the sense the rule means.
  { files: ['src/app/**/page.tsx', 'src/app/**/layout.tsx'], rules: { 'react-hooks/purity': 'off' } },
];
export default config;

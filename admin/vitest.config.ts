import { defineConfig, mergeConfig } from 'vitest/config';

import viteConfig from './vite.config.ts';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      globals: true,
      environment: 'jsdom',
      // Same origin as jsdom's page, so requests (answered by MSW) need no CORS preflight.
      env: { VITE_APP_API_URL: 'http://localhost:3000/api/v1' },
      setupFiles: ['./src/testing/setup-tests.ts'],
      include: ['src/**/*.{test,spec}.{ts,tsx}'],
      css: false,
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/shared/ui/**', 'src/testing/**', 'src/**/*.d.ts', 'src/main.tsx'],
      },
    },
  }),
);

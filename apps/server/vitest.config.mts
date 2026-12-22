import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/{unit,integration}/**/*.test.ts'], // test/contract needs a running server: npm run test:contract
    setupFiles: ['test/setup.ts'],
    globalSetup: ['test/globalSetup.ts'],
    // Integration tests share one Postgres database, so files run one at a time.
    fileParallelism: false,
    testTimeout: 15_000,
    coverage: { include: ['src/**'], reporter: ['text'] },
  },
});

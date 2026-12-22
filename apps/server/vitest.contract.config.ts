import { defineConfig } from 'vitest/config';

/** Runs against a server that is already up: TARGET_URL, or http://localhost:4000. */
export default defineConfig({
  test: { environment: 'node', include: ['test/contract/**/*.test.ts'], testTimeout: 30_000 },
});

import { defineConfig } from 'vitest/config';

/** Runs against a server on this machine that is already up: TARGET_URL, or http://127.0.0.1:4000. */
export default defineConfig({
  test: { environment: 'node', include: ['test/attack/**/*.test.ts'], testTimeout: 90_000 },
});

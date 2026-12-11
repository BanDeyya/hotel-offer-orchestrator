import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The first run downloads Temporal's test server, hence the long hook timeout.
  test: { include: ['test/**/*.test.ts'], testTimeout: 30_000, hookTimeout: 180_000 },
});

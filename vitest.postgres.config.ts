import { defineConfig } from 'vitest/config';

// `pnpm test:postgres`: the built app on a real PostgreSQL, and what several people do at once there (test/kit/README.md).
export default defineConfig({
  test: {
    include: ['test/postgres/**/*.test.ts'],
    // Each file builds and starts an app of its own, on an empty database, and signs its users in.
    hookTimeout: 180_000,
    testTimeout: 180_000,
    // One app at a time: a second one would take the processor away from the calls being raced.
    fileParallelism: false,
  },
});

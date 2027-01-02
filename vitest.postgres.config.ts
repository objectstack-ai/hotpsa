import { defineConfig } from 'vitest/config';

// Files that are not about races: who may do what, the sample data, an installation. ⛔ A file whose subject is what several people do at once is not
// named here. The two races in the access test, and the two in the reminder test, are decided by one row of the database, however busy the machine is.
const WITHOUT_RACES = ['access', 'closed-time-installed', 'demo', 'hours-left', 'hours-of-a-day-zone', 'jobs', 'reminder', 'start', 'week-rows', 'week-rows-night', 'without-position'].map((name) => `test/postgres/${name}.test.ts`);

// Each file starts an app of its own, on an empty database, and signs its users in.
const timeouts = { hookTimeout: 180_000, testTimeout: 180_000 };

// `pnpm test:postgres`: the built app on a real PostgreSQL, and what several people do at once there (test/kit/README.md).
export default defineConfig({
  test: {
    globalSetup: 'test/built-once.ts',
    projects: [
      { test: { ...timeouts, name: 'side by side', include: WITHOUT_RACES, maxWorkers: 3, sequence: { groupOrder: 0 } } },
      // One app at a time: a second one would take the processor away from the calls being raced.
      { test: { ...timeouts, name: 'one at a time', include: ['test/postgres/**/*.test.ts'], exclude: WITHOUT_RACES, fileParallelism: false, sequence: { groupOrder: 1 } } },
    ],
  },
});

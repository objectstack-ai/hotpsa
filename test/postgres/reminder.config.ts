import { defineStack } from '@objectstack/spec';
import config from '../../objectstack.config';

/**
 * The app with a clock that stands still at 9:10 on Monday, 9 March 2026, in Tokyo: ten past midnight in UTC. The job comes every two seconds, so that
 * nobody has to wait for a quarter of an hour. Everything else is the job of the app.
 */
const STANDING = `const Date = class extends globalThis.Date { constructor(...given) { if (given.length > 0) super(...given); else super('2026-03-09T00:10:00Z'); } static now() { return new this().getTime(); } };\n`;
export default defineStack({
  ...config,
  actions: [], // they stand in their objects by now
  jobs: config.jobs?.map((job) => ({
    ...job,
    schedule: { type: 'cron' as const, expression: '*/2 * * * * *', timezone: 'UTC' },
    body: { ...job.body!, source: STANDING + job.body!.source },
  })),
});

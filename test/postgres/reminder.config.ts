import { defineStack } from '@objectstack/spec';
import config from '../../objectstack.config';

/** The app, whose jobs come every two seconds, so that nobody has to wait for a quarter of an hour. */
export default defineStack({
  ...config,
  actions: [], // they stand in their objects by now
  jobs: config.jobs?.map((job) => ({ ...job, schedule: { type: 'cron' as const, expression: '*/2 * * * * *', timezone: 'UTC' } })),
});

// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { defineJob } from '@objectstack/spec';
import { checkRows } from '../logic/check_rows.js';

/** Every night, half an hour after `nightly.flow.ts`, which begins at the same hour for every company. */
export const WeekRowsCheckJob = defineJob({
  name: 'psa_week_rows_check',
  label: 'Check of My Week',
  description: 'Every night: makes the next weeks of everybody who is active in People, and puts right each row of My Week that does not match the time entries. What was wrong stands in the log of the server.',
  schedule: { type: 'cron', expression: '30 1 * * *', timezone: 'UTC' },
  handler: checkRows,
  capabilities: ['api.read', 'api.write', 'api.transaction', 'log'],
  timeoutMs: 600_000,
});

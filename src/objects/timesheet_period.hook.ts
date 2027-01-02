// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';

/**
 * `timesheet_period`: a timesheet is always a whole week. A new one takes the Monday and the Sunday of the day that is given, and nobody, the app
 * included, changes its days after that. With the days, the unique index on the object keeps one timesheet for each person, project and week.
 */
const timesheetPeriod: Hook = {
  name: 'timesheet_period',
  object: 'psa_timesheet',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 30, // before every hook that reads the period, `timesheet_turn.hook.ts` the first of them
  refusals: {
    VALIDATION_FAILED: {
      message: 'A timesheet is always a whole week, from Monday to Sunday, so its days cannot be changed. Hours of another week go on the timesheet of that week.',
      status: 400,
      params: ['from', 'to'],
      reasons: {
        several_weeks: { message: 'A timesheet is always a whole week, from Monday to Sunday, and {{from}} and {{to}} are not in the same one. Create a timesheet for each week.' },
      },
    },
  },
  description: 'Make every timesheet a whole week, from Monday to Sunday, and refuse a change of its days.',
  handler: async (ctx: HookContext) => {
    const input = ctx.input as Record<string, unknown> | undefined;
    if (!input) return;
    const date = (value: unknown): string => (typeof value === 'string' ? value.slice(0, 10) : '');
    if (ctx.event === 'beforeUpdate') {
      // An import sends every column, also the days that stay as they are.
      if (['period_start', 'period_end'].some((key) => key in input && date(input[key]) !== date(ctx.previous?.[key]))) throw Object.assign(new Error(), { code: 'VALIDATION_FAILED' });
      return;
    }
    const mondayOf = (day: string): string => {
      const at = Date.parse(`${day}T00:00:00Z`);
      return Number.isFinite(at) ? new Date(at - ((new Date(at).getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10) : '';
    };
    const [from, to] = [date(input.period_start), date(input.period_end)];
    const monday = mondayOf(from);
    if (!monday) return; // the field itself refuses no day, or what is none
    if (to && mondayOf(to) !== monday) throw Object.assign(new Error(), { code: 'VALIDATION_FAILED', reason: 'several_weeks', params: { from, to } });
    input.period_start = monday;
    input.period_end = new Date(Date.parse(monday) + 6 * 86_400_000).toISOString().slice(0, 10);
  },
};

export default timesheetPeriod;

// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * `timesheet_period`: a timesheet keeps its hours inside its period, whoever changes it. It looks at the timesheet and the hours as they are
 * stored, so the other rules of a period come first. As the system: who may change it is settled by now, in `timesheet_turn.hook.ts`.
 *
 * By then that hook holds the timesheet, as a booking does (`time_entry_turn.hook.ts` names the order), so this one takes nothing more: hours that
 * were on their way are in, and hours that come now wait, and are judged by the new period. A restore needs nothing here: a timesheet comes back with
 * the hours and the period that it was deleted with, and `time_entry_costing.hook.ts` holds an entry that comes back alone to the period of today.
 */
const timesheetPeriod: Hook = {
  name: 'timesheet_period',
  object: 'psa_timesheet',
  events: ['afterUpdate'],
  priority: 90, // before `timesheet_move.hook.ts`, which would name any of the days that fall out
  runAs: 'system',
  refusals: {
    VALIDATION_FAILED: {
      message: 'This timesheet has hours on {{day}}, which is outside the new period ({{from}} – {{to}}). Move or delete those hours first, or choose a period that includes them.',
      status: 400,
      params: ['day', 'from', 'to'],
    },
  },
  description: 'Refuse a period that leaves out hours of the timesheet.',
  handler: async (ctx: HookContext) => {
    const api = ctx.api as HookApi | undefined;
    const input = (ctx.input ?? {}) as Record<string, unknown>;
    const id = ctx.previous?.id;
    if (!api || !id || !('period_start' in input || 'period_end' in input)) return;
    const date = (value: unknown): string => (typeof value === 'string' ? value.slice(0, 10) : '');
    const sheet = await api.object('psa_timesheet').findOne({ where: { id }, fields: ['id', 'period_start', 'period_end'] });
    const [from, to] = [date(sheet?.period_start), date(sheet?.period_end)];
    const [first] = await api.object('psa_time_entry').find({
      where: { psa_timesheet: id, $or: [{ entry_date: { $lt: from } }, { entry_date: { $gt: to } }] },
      fields: ['id', 'entry_date'],
      orderBy: [{ field: 'entry_date', order: 'asc' }],
      top: 1,
    });
    if (first) throw Object.assign(new Error(), { code: 'VALIDATION_FAILED', params: { day: date(first.entry_date), from, to } });
  },
};

export default timesheetPeriod;

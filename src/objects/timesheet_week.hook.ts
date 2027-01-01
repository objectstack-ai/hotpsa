// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * A timesheet that is submitted, rejected, recalled, moved or deleted reaches the weeks of its person that have a row:
 * `person_week.hook.ts` works them out. As the system, since nobody writes what such a row says.
 */
const timesheetWeek: Hook = {
  name: 'timesheet_week',
  object: 'psa_timesheet',
  events: ['afterUpdate', 'afterDelete', 'afterRestore'],
  priority: 210, // after `time_entry_closed_day.hook.ts`, which holds the settings
  runAs: 'system',
  description: 'Keep the weeks of a person in step with the state of their timesheets.',
  handler: async (ctx: HookContext) => {
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const input = (ctx.input ?? {}) as Record<string, unknown>;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const day = (value: unknown): string => (typeof value === 'string' ? value.slice(0, 10) : '');
    if (ctx.event === 'afterUpdate') {
      const isDone = (status: unknown): boolean => status === 'submitted' || status === 'approved';
      const moved = ['owner_id', 'psa_project'].some((key) => key in input && refId(input[key]) !== refId(previous[key]))
        || ['period_start', 'period_end'].some((key) => key in input && day(input[key]) !== day(previous[key]));
      if (!moved && !('status' in input && isDone(input.status) !== isDone(previous.status))) return;
    }
    const result = (ctx.result && typeof ctx.result === 'object' ? ctx.result : {}) as Record<string, unknown>;
    const states = ctx.event === 'afterDelete' ? [previous] : [previous, { ...previous, ...input, ...result }];
    const unique = (ids: string[]): string[] => ids.filter((id, i, all) => id !== '' && all.indexOf(id) === i).sort();
    const people = unique(states.map((one) => refId(one.owner_id)));
    const from = states.map((one) => day(one.period_start)).filter((one) => one !== '').sort()[0];
    const to = states.map((one) => day(one.period_end)).filter((one) => one !== '').sort().pop();
    if (people.length === 0 || !from || !to) return;
    // ⛔ In the order that `person_week.hook.ts` names. The totals follow a restore on their own, so it takes no project. Its hours come back after
    // it and take the settings, so those are held here already.
    if (ctx.event === 'afterRestore') await api.object('psa_settings').find({ fields: ['id'], top: 1, lockRows: true });
    else for (const id of unique(states.map((one) => refId(one.psa_project)))) await api.object('psa_project').find({ where: { id }, fields: ['id'], lockRows: true });
    await api.object('sys_user').find({ where: { id: { $in: people } }, fields: ['id'], lockRows: true });
    const first = new Date(Date.parse(`${from}T00:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10);
    const rows = await api.object('psa_person_week').find({ where: { person: { $in: people }, week_start: { $gte: first, $lte: to } }, fields: ['id', 'all_submitted'] });
    for (const row of rows) await api.object('psa_person_week').update({ id: String(row.id), all_submitted: row.all_submitted }, { where: { id: row.id } });
  },
};

export default timesheetWeek;

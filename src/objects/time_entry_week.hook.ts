// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * Hours that are booked, moved or deleted reach the week of their person, if it has a row: `person_week.hook.ts` works it out.
 * As the system, since nobody writes what such a row says.
 */
const timeEntryWeek: Hook = {
  name: 'time_entry_week',
  object: 'psa_time_entry',
  events: ['afterInsert', 'afterUpdate', 'afterDelete', 'afterRestore'],
  priority: 210, // after `time_entry_closed_day.hook.ts`, which holds the settings
  runAs: 'system',
  description: 'Keep the week of a person in step with their hours, and take Nothing to Book away when hours are booked after all.',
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
    if (ctx.event === 'afterUpdate' && !['hours', 'entry_date', 'psa_timesheet'].some((key) => key in input)) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const result = (ctx.result && typeof ctx.result === 'object' ? ctx.result : {}) as Record<string, unknown>;
    const now = ctx.event === 'afterDelete' ? {} : { ...previous, ...input, ...result };

    const DAY = 86_400_000;
    const mondayOf = (value: unknown): string => {
      const at = typeof value === 'string' ? Date.parse(`${value.slice(0, 10)}T00:00:00Z`) : NaN;
      return Number.isFinite(at) ? new Date(at - ((new Date(at).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10) : '';
    };
    const touched = [previous, now as Record<string, unknown>].map((one) => ({ sheet: refId(one.psa_timesheet), week: mondayOf(one.entry_date) }));
    const sheetIds = touched.map((one) => one.sheet).filter((id, i, all) => id !== '' && all.indexOf(id) === i);
    if (sheetIds.length === 0) return;
    const sheets = await api.object('psa_timesheet').find({ where: { id: { $in: sheetIds } }, fields: ['id', 'owner_id', 'psa_project'] });
    const people = sheets.map((one) => refId(one.owner_id)).filter((id, i, all) => id !== '' && all.indexOf(id) === i).sort();
    const projects = sheets.map((one) => refId(one.psa_project)).filter((id, i, all) => id !== '' && all.indexOf(id) === i).sort();
    if (people.length === 0) return;
    // ⛔ In the order that `person_week.hook.ts` names. The totals take the projects right after this anyway, but for a restore, which they follow on their own.
    if (ctx.event !== 'afterRestore') for (const id of projects) await api.object('psa_project').find({ where: { id }, fields: ['id'], lockRows: true });
    await api.object('sys_user').find({ where: { id: { $in: people } }, fields: ['id'], lockRows: true });
    const weeks = touched.map((one) => one.week).filter((one, i, all) => one !== '' && all.indexOf(one) === i);
    const rows = await api.object('psa_person_week').find({ where: { person: { $in: people }, week_start: { $in: weeks } }, fields: ['id', 'all_submitted'] });
    for (const row of rows) await api.object('psa_person_week').update({ id: String(row.id), all_submitted: row.all_submitted }, { where: { id: row.id } });
  },
};

export default timeEntryWeek;

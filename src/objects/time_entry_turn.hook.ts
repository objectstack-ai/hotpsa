// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { BatchHookContext, Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * The turn of a booking. These hooks run as the system, since the person may not edit the staffing or the
 * project, and hold rows until the booking is saved, writing nothing to them.
 *
 * ⛔ Everybody holds staffing rows first, then timesheets, then projects, and of several the smaller id first,
 * so that no two wait for each other: these, `time_entry_costing.hook.ts`, `timesheet_turn.hook.ts` and
 * `timesheet_approver.hook.ts`. The user row of a person comes last of all (`person_week.hook.ts`). The totals of a timesheet write in the same order. Only the platform holds a
 * project or a job first, while it deletes it: a booking in that moment can be refused, with the request to send it again.
 */

/**
 * `time_entry_turn`: new entries, all of one save or import together. The staffing row lets one booking at a
 * time start a person's week on a project, so that a week saved all at once gets one timesheet.
 */
const timeEntryTurn: Hook = {
  name: 'time_entry_turn',
  object: 'psa_time_entry',
  events: ['beforeInsert'],
  batch: true,
  priority: 40,
  runAs: 'system',
  refusals: {
    CONCURRENT_UPDATE: { message: 'The timesheet for these hours has just been changed somewhere else, so they were not saved. Save them again.', status: 409 },
  },
  description: 'Let only one booking at a time start a person\'s week on a project, and let the bookings of several imports follow one another.',
  handler: async (ctx: BatchHookContext<'psa_time_entry', 'beforeInsert'>) => {
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const api = ctx.api as unknown as HookApi | undefined;
    if (!api) return;
    const owner = ctx.user?.id ?? '';
    const day = (value: unknown): string => (typeof value === 'string' ? value.slice(0, 10) : '');
    const wanted: { project: string; day: string }[] = [];
    const sheetIds: string[] = [];
    for (const { input } of ctx.records) {
      const named = refId(input.psa_timesheet);
      const project = refId(input.psa_project);
      const date = day(input.entry_date);
      if (named) sheetIds.push(named);
      else if (owner && project && date && !wanted.some((one) => one.project === project && one.day === date)) wanted.push({ project, day: date });
    }
    const projectIds = [...new Set(wanted.map((one) => one.project))];
    const sheets = async () => (projectIds.length === 0 ? [] : await api.object('psa_timesheet').find({
      where: { owner_id: owner, psa_project: { $in: projectIds } },
      fields: ['id', 'owner_id', 'psa_project', 'period_start', 'period_end'],
    }));
    const covers = (sheet: Record<string, unknown>, one: { project: string; day: string }): boolean =>
      refId(sheet.owner_id) === owner && refId(sheet.psa_project) === one.project && day(sheet.period_start) <= one.day && one.day <= day(sheet.period_end);
    let found = await sheets();
    const starting = wanted.filter((one) => !found.some((sheet) => covers(sheet, one)));
    if (starting.length > 0) {
      const rows = await api.object('psa_project_member').find({ where: { psa_project: { $in: starting.map((one) => one.project) }, person: owner }, fields: ['id'] });
      for (const id of rows.map((row) => String(row.id)).sort()) await api.object('psa_project_member').find({ where: { id }, fields: ['id'], lockRows: true });
      found = await sheets(); // one of them may have been started while this waited
    }
    for (const sheet of found) if (wanted.some((one) => covers(sheet, one))) sheetIds.push(String(sheet.id));
    const allProjects = new Set(projectIds);
    for (const id of [...new Set(sheetIds)].sort()) {
      const [held] = await api.object('psa_timesheet').find({ where: { id }, fields: ['id', 'owner_id', 'psa_project', 'period_start', 'period_end'], lockRows: true });
      if (held) allProjects.add(refId(held.psa_project));
      const before = found.find((sheet) => sheet.id === id);
      if (before && wanted.some((one) => covers(before, one) && !(held && covers(held, one)))) throw Object.assign(new Error(), { code: 'CONCURRENT_UPDATE' });
    }
    // A new timesheet takes the cost record of its project at once, and the project comes before that. Without one they are taken when the entries are in (`time_entry_projects_turn`), so that
    // a long import keeps nobody else waiting until then.
    if (starting.length > 0) for (const id of [...allProjects].sort()) await api.object('psa_project').find({ where: { id }, fields: ['id'], lockRows: true });
  },
};

/**
 * `time_entry_projects_turn`: the projects of entries that came together, before the totals reach them. Also when there is one: the totals reach its
 * job before it, and whoever changes that job holds the project first.
 */
const timeEntryProjectsTurn: Hook = {
  name: 'time_entry_projects_turn',
  object: 'psa_time_entry',
  events: ['afterInsert'],
  batch: true,
  priority: 40,
  runAs: 'system',
  description: 'Hold the projects of new hours before the totals of their jobs and their timesheets follow.',
  handler: async (ctx: BatchHookContext<'psa_time_entry', 'afterInsert'>) => {
    const api = ctx.api as unknown as HookApi | undefined;
    const projectIds = [...new Set(ctx.records.map(({ result }) => String(result.psa_project ?? '')))].filter((id) => id !== '').sort();
    if (api) for (const id of projectIds) await api.object('psa_project').find({ where: { id }, fields: ['id'], lockRows: true });
  },
};

/** `time_entry_move_turn`: an entry that moves to a week that has no timesheet yet. Any other is held in `time_entry_costing.hook.ts`. */
const timeEntryMoveTurn: Hook = {
  name: 'time_entry_move_turn',
  object: 'psa_time_entry',
  events: ['beforeUpdate'],
  priority: 40,
  runAs: 'system',
  refusals: {
    CONCURRENT_UPDATE: { message: 'This time entry has just been changed somewhere else. Load it again, and repeat your change if it is still needed.', status: 409 },
  },
  description: 'Let only one booking at a time start a person\'s week on a project, also when an entry moves there.',
  handler: async (ctx: HookContext) => {
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const api = ctx.api as HookApi | undefined;
    const input = ctx.input as Record<string, unknown> | undefined;
    if (!api || !input) return;
    if ('psa_timesheet' in input && refId(input.psa_timesheet)) return;
    if (!('psa_project' in input) && !('entry_date' in input)) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const owner = refId(previous.owner_id) || (ctx.user?.id ?? '');
    const from = refId(previous.psa_project);
    const projectId = refId('psa_project' in input ? input.psa_project : from);
    const date = 'entry_date' in input ? input.entry_date : previous.entry_date;
    const day = typeof date === 'string' ? date.slice(0, 10) : '';
    if (!owner || !projectId || !day) return;

    const covered = async (): Promise<boolean> => (await api.object('psa_timesheet').find({
      where: { owner_id: owner, psa_project: projectId, period_start: { $lte: day }, period_end: { $gte: day } },
      fields: ['id'],
      top: 1,
    })).length > 0;
    if (await covered()) return;
    const rows = await api.object('psa_project_member').find({ where: { psa_project: projectId, person: owner }, fields: ['id'] });
    for (const id of rows.map((row) => String(row.id)).sort()) await api.object('psa_project_member').find({ where: { id }, fields: ['id'], lockRows: true });
    if (await covered()) return; // started while this waited: `time_entry_costing.hook.ts` holds it before the projects
    const leaving = refId(previous.psa_timesheet);
    if (leaving) await api.object('psa_timesheet').find({ where: { id: leaving }, fields: ['id'], lockRows: true });
    // While this waited, its timesheet may have gone to another project, which is not one of those that are taken here.
    const entry = await api.object('psa_time_entry').findOne({ where: { id: previous.id }, fields: ['id', 'psa_project'] });
    if (!entry || refId(entry.psa_project) !== from) throw Object.assign(new Error(), { code: 'CONCURRENT_UPDATE' });
    const projectIds = [from, projectId].filter((id, i, all) => id !== '' && all.indexOf(id) === i).sort();
    for (const id of projectIds) await api.object('psa_project').find({ where: { id }, fields: ['id'], lockRows: true });
  },
};

export default [timeEntryTurn, timeEntryProjectsTurn, timeEntryMoveTurn];

// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { BatchHookContext, Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

const CLOSED = {
  message: 'Time is closed through {{closed}}, so hours on {{day}} can no longer be added, changed, moved or deleted. Enter them on a later day, or ask a project accountant to open that day again.',
  status: 409,
  params: ['closed', 'day'],
};

/*
 * Up to the day through which time is closed, hours stay as they are, whoever writes them.
 *
 * Each of these hooks holds the row of the settings until the change is saved. So hours are saved before time is closed, or they wait
 * and are refused. That row is the same for the whole company, so it is asked for last, when the hours are stored: an import keeps
 * the others waiting for its last step alone. ⛔ Everybody holds staffing rows first, then timesheets, then projects, of several the
 * smaller id first, and then the settings: these hooks, and `send_back.action.ts`.
 */

/** `time_entry_closed_day_new`: new hours, all of one save or import together. */
const newHours: Hook = {
  name: 'time_entry_closed_day_new',
  object: 'psa_time_entry',
  events: ['afterInsert'],
  batch: true,
  priority: 200,
  runAs: 'system',
  refusals: { RECORD_LOCKED: CLOSED },
  description: 'Take no new hours up to the day through which time is closed.',
  handler: async (ctx: BatchHookContext<'psa_time_entry', 'afterInsert'>) => {
    const api = ctx.api as unknown as HookApi | undefined;
    if (!api) return;
    const ids = (field: string): string[] =>
      [...new Set(ctx.records.map(({ result }) => String((result as Record<string, unknown>)[field] ?? '')))].filter((id) => id !== '').sort();
    for (const id of ids('psa_timesheet')) await api.object('psa_timesheet').find({ where: { id }, fields: ['id'], lockRows: true });
    for (const id of ids('psa_project')) await api.object('psa_project').find({ where: { id }, fields: ['id'], lockRows: true });
    const [settings] = await api.object('psa_settings').find({ fields: ['id', 'closed_through'], top: 1, lockRows: true });
    const closed = String(settings?.closed_through ?? '').slice(0, 10);
    const [day] = ctx.records.map(({ result }) => String(result.entry_date ?? '').slice(0, 10)).filter((one) => one !== '' && one <= closed).sort();
    if (day) throw Object.assign(new Error(), { code: 'RECORD_LOCKED', params: { closed, day } });
  },
};

/** `time_entry_closed_day`: hours that are changed, moved, deleted or restored. */
const sameHours: Hook = {
  name: 'time_entry_closed_day',
  object: 'psa_time_entry',
  events: ['afterUpdate', 'afterDelete', 'afterRestore'],
  priority: 200,
  runAs: 'system',
  refusals: { RECORD_LOCKED: CLOSED },
  description: 'Keep the hours up to the day through which time is closed as they are.',
  handler: async (ctx: HookContext) => {
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    // As they were, and as they are now. What is deleted has no now, and what is restored no before.
    const rows = [ctx.previous, ctx.event === 'afterDelete' ? null : { ...(ctx.previous ?? {}), ...(ctx.input ?? {}), ...((ctx.result as object | null) ?? {}) }] as (Record<string, unknown> | null)[];
    const values = (field: string): string[] => [...new Set(rows.map((row) => row?.[field]).filter((value): value is string => typeof value === 'string' && value !== ''))].sort();
    for (const id of values('psa_timesheet')) await api.object('psa_timesheet').find({ where: { id }, fields: ['id'], lockRows: true });
    for (const id of values('psa_project')) await api.object('psa_project').find({ where: { id }, fields: ['id'], lockRows: true });
    const [settings] = await api.object('psa_settings').find({ fields: ['id', 'closed_through'], top: 1, lockRows: true });
    const closed = String(settings?.closed_through ?? '').slice(0, 10);
    const [day] = values('entry_date').map((one) => one.slice(0, 10)).filter((one) => one <= closed);
    if (day) throw Object.assign(new Error(), { code: 'RECORD_LOCKED', params: { closed, day } });
  },
};

/** `timesheet_closed_day`: hours on a closed day do not go to another project, or to somebody else, with their timesheet either. */
const timesheetClosedDay: Hook = {
  name: 'timesheet_closed_day',
  object: 'psa_timesheet',
  events: ['beforeUpdate', 'beforeDelete'],
  priority: 200,
  runAs: 'system',
  refusals: { RECORD_LOCKED: CLOSED },
  description: 'Keep a timesheet with hours on a closed day on its project and with its person.',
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
    const moves = ['psa_project', 'owner_id'].some((key) => key in input && refId(input[key]) !== refId(previous[key]));
    if (ctx.event === 'beforeUpdate' && !moves) return;
    const date = (value: unknown): string => (typeof value === 'string' ? value.slice(0, 10) : '');
    await api.object('psa_timesheet').find({ where: { id: previous.id }, fields: ['id'], lockRows: true });
    for (const id of [...new Set([refId(previous.psa_project), refId(input.psa_project)])].filter((one) => one !== '').sort()) {
      await api.object('psa_project').find({ where: { id }, fields: ['id'], lockRows: true });
    }
    const [settings] = await api.object('psa_settings').find({ fields: ['id', 'closed_through'], top: 1, lockRows: true });
    const closed = date(settings?.closed_through);
    if (closed === '') return;
    const [entry] = await api.object('psa_time_entry').find({ where: { psa_timesheet: previous.id, entry_date: { $lte: closed } }, fields: ['id', 'entry_date'], top: 1 });
    if (entry) throw Object.assign(new Error(), { code: 'RECORD_LOCKED', params: { closed, day: date(entry.entry_date) } });
  },
};

export default [newHours, sameHours, timesheetClosedDay];

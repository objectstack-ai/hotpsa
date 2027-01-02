// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * A job sums its approved hours, and a sum filters only by fields of its own rows. So the state of a timesheet is copied onto its hours whenever it
 * changes. Hours that are booked or moved take it along by themselves (`time_entry_costing.hook.ts`).
 */
const timesheetState: Hook = {
  name: 'timesheet_state',
  object: 'psa_timesheet',
  events: ['afterUpdate'],
  priority: 120, // after `timesheet_move.hook.ts`
  runAs: 'system',
  description: 'Copy the state of a timesheet onto its hours.',
  handler: async (ctx: HookContext) => {
    const api = ctx.api as HookApi | undefined;
    const input = (ctx.input ?? {}) as Record<string, unknown>;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const id = typeof previous.id === 'string' ? previous.id : '';
    if (!api || !id || !('status' in input) || input.status === previous.status) return;
    // ⛔ The project comes before its jobs, whose sums follow: everybody who books holds it first too.
    const sheet = await api.object('psa_timesheet').findOne({ where: { id }, fields: ['id', 'psa_project'] });
    if (sheet?.psa_project) await api.object('psa_project').find({ where: { id: String(sheet.psa_project) }, fields: ['id'], lockRows: true });
    await api.object('psa_time_entry').update({ timesheet_status: input.status }, { where: { psa_timesheet: id }, multi: true });
  },
  capabilities: ['api.read', 'api.write'],
};

export default timesheetState;

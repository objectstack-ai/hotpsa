// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * `timesheet_move`: a timesheet that moves to another project takes its hours along, or is refused.
 * `time_entry_costing.hook.ts` takes their cost and price again by the staffing there, and refuses who is not staffed.
 * As the system, since the person may not write the project of hours that stand on a timesheet. `timesheet_turn.hook.ts` holds
 * the timesheet and both projects by now, so no entry comes or goes meanwhile.
 */
const timesheetMove: Hook = {
  name: 'timesheet_move',
  object: 'psa_timesheet',
  events: ['afterUpdate'],
  priority: 100,
  runAs: 'system',
  description: 'Take the hours of a timesheet along to another project, with the cost and the price that hold there.',
  handler: async (ctx: HookContext) => {
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const api = ctx.api as HookApi | undefined;
    const input = (ctx.input ?? {}) as Record<string, unknown>;
    const sheet = refId(ctx.previous);
    const project = refId(input.psa_project);
    if (!api || !sheet || !project) return;
    const entries = await api.object('psa_time_entry').find({ where: { psa_timesheet: sheet }, fields: ['id', 'psa_project'] });
    const behind = entries.filter((one) => refId(one.psa_project) !== project);
    if (behind.length === 0) return;
    await api.object('psa_time_entry').updateEach(behind.map((one) => ({ where: { id: String(one.id) }, data: { psa_timesheet: sheet, psa_project: project } })));
  },
};

export default timesheetMove;

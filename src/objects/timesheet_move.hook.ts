// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * `timesheet_move`: a timesheet that moves to another project takes its hours along, or is refused.
 * `time_entry_costing.hook.ts` takes their cost and price again by the staffing there, and refuses who is not staffed.
 * As the system: who may move it is settled by now, in `timesheet_turn.hook.ts`. That holds the
 * timesheet and both projects, so no entry comes or goes meanwhile.
 */
const timesheetMove: Hook = {
  name: 'timesheet_move',
  object: 'psa_timesheet',
  events: ['afterUpdate'],
  priority: 100,
  runAs: 'system',
  refusals: {
    DUPLICATE_VALUE: {
      message: 'There are hours for several jobs on {{day}}, and this person has one job on the other project. A job takes one time entry a day, so put them together in one first.',
      status: 409,
      params: ['day'],
    },
  },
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
    const entries = await api.object('psa_time_entry').find({ where: { psa_timesheet: sheet }, fields: ['id', 'psa_project', 'owner_id', 'entry_date', 'hours'] });
    const behind = entries.filter((one) => refId(one.psa_project) !== project);
    if (behind.length === 0) return;
    // All go to the one job that the person has there, and the hooks of the entries look at each alone.
    const days = behind.filter((one) => Number(one.hours) > 0).map((one) => String(one.entry_date).slice(0, 10));
    const day = days.find((one, at) => days.indexOf(one) !== at);
    if (day) {
      const staffing = await api.object('psa_project_member').find({ where: { psa_project: project, person: refId(behind[0].owner_id) }, fields: ['id', 'psa_project_job'] });
      if (new Set(staffing.map((row) => refId(row.psa_project_job)).filter((id) => id !== '')).size === 1) throw Object.assign(new Error(), { code: 'DUPLICATE_VALUE', params: { day } });
    }
    await api.object('psa_time_entry').updateEach(behind.map((one) => ({ where: { id: String(one.id) }, data: { psa_timesheet: sheet, psa_project: project } })));
  },
};

export default timesheetMove;

// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * `time_entry_turn` (as the system, since the person may not edit the staffing) lets one
 * booking at a time start a week, so that a week saved all at once gets one timesheet.
 */
const timeEntryTurn: Hook = {
  name: 'time_entry_turn',
  object: 'psa_time_entry',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 40,
  runAs: 'system',
  description: 'Let only one booking at a time start a person\'s week on a project, so that entries saved in the same moment share one timesheet.',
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
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    if (ctx.event === 'beforeUpdate' && !('psa_project' in input) && !('entry_date' in input)) return;
    const owner = refId(previous.owner_id) || (ctx.user?.id ?? '');
    const projectId = refId('psa_project' in input ? input.psa_project : previous.psa_project);
    const date = 'entry_date' in input ? input.entry_date : previous.entry_date;
    const day = typeof date === 'string' ? date.slice(0, 10) : '';
    if (!owner || !projectId || !day) return;

    const covering = await api.object('psa_timesheet').find({
      where: { owner_id: owner, psa_project: projectId, period_start: { $lte: day }, period_end: { $gte: day } },
      fields: ['id'],
      top: 1,
    });
    if (covering.length > 0) return;
    // Holds the staffing row until this booking is saved, and writes nothing to it. The next booking
    // waits here, and then finds the timesheet this one made.
    await api.object('psa_project_member').find({
      where: { psa_project: projectId, person: owner },
      fields: ['id'],
      lockRows: true,
    });
  },
};

export default timeEntryTurn;

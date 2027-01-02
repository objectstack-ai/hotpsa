// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * Only the person whose hours they are submits a timesheet, and only one with hours on it. Runs as the caller, after `timesheet_turn`, which
 * holds the timesheet: so no entry comes or goes until it is saved.
 */
const timesheetSubmit: Hook = {
  name: 'timesheet_submit',
  object: 'psa_timesheet',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 90,
  refusals: {
    FORBIDDEN: { message: 'A timesheet is submitted by the person whose hours it holds. Ask them to submit it.', status: 403 },
    VALIDATION_FAILED: { message: 'There are no hours on this timesheet, so there is nothing to approve. Enter them first, or delete the timesheet.', status: 400 },
  },
  description: 'Refuse a submission by anybody but the person whose hours they are, and one without hours.',
  handler: async (ctx: HookContext) => {
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const input = ctx.input as Record<string, unknown> | undefined;
    const user = ctx.user?.id;
    if (!input || !user || ctx.session?.isSystem) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    if (input.status !== 'submitted' || previous.status === 'submitted') return;
    // Whose hours they were before this write: handing them over in the same call does not open it.
    const before = refId(previous.owner_id);
    const after = 'owner_id' in input ? refId(input.owner_id) : before;
    if ((after !== '' && after !== user) || (before !== '' && before !== user)) {
      const message = 'A timesheet is submitted by the person whose hours it holds. Ask them to submit it.';
      throw Object.assign(new Error(message), { code: 'FORBIDDEN', status: 403, userMessage: message });
    }
    const api = ctx.api as HookApi | undefined;
    const [hours] = api && previous.id ? await api.object('psa_time_entry').find({ where: { psa_timesheet: previous.id }, fields: ['id'], top: 1 }) : [];
    if (!hours) throw Object.assign(new Error('There are no hours on this timesheet, so there is nothing to approve. Enter them first, or delete the timesheet.'), { code: 'VALIDATION_FAILED' });
  },
};

export default timesheetSubmit;

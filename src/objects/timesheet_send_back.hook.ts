// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';

/**
 * An approved timesheet goes back to Draft through Send Back alone (`send_back.action.ts`), which says who may, and writes the
 * reason as the system. The reason goes when the timesheet is submitted again; the history keeps it.
 */
const timesheetSendBack: Hook = {
  name: 'timesheet_send_back',
  object: 'psa_timesheet',
  events: ['beforeUpdate'],
  priority: 95,
  refusals: {
    RECORD_LOCKED: { message: 'This timesheet has been approved. To correct it, ask the project\'s manager or a project director to choose Send Back on it.', status: 409 },
  },
  description: 'Let an approved timesheet go back to Draft through Send Back alone, and drop the reason when it is submitted again.',
  handler: async (ctx: HookContext) => {
    const input = (ctx.input ?? {}) as Record<string, unknown>;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    if (previous.status === 'approved' && 'status' in input && input.status !== 'approved' && ctx.user?.id && !ctx.session?.isSystem) {
      throw Object.assign(new Error(), { code: 'RECORD_LOCKED' });
    }
    if (input.status === 'submitted' && previous.sent_back_reason) input.sent_back_reason = null;
  },
};

export default timesheetSendBack;

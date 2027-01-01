// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * Only the person changes their timesheet, whoever it is shared with; an administrator may too.
 * One change of it at a time, so that one submission asks for one approval, and what was
 * submitted stays as it was. As the system, since the person may not edit the project whose
 * row it holds. What the flow and the totals write comes without it: those have their turn already.
 */
const timesheetTurn: Hook = {
  name: 'timesheet_turn',
  object: 'psa_timesheet',
  events: ['beforeUpdate', 'beforeDelete'],
  priority: 40,
  runAs: 'system',
  refusals: {
    FORBIDDEN: { message: 'A timesheet is changed only by the person whose hours it holds. Its approver approves or rejects it from their Inbox.', status: 403 },
    RECORD_LOCKED: {
      message: 'This timesheet has been submitted, so its person, project and period cannot change.',
      status: 409,
      reasons: {
        waiting: { message: 'This timesheet has been submitted. To correct it, recall it from its approval. If no approval is waiting, ask an administrator to reject it.' },
      },
    },
    CONCURRENT_UPDATE: { message: 'This timesheet has just been changed somewhere else. Load it again, and repeat your change if it is still needed.', status: 409 },
  },
  description: 'Leave a timesheet to its person, let only one change of it happen at a time, and keep person, project and period from its submission on.',
  handler: async (ctx: HookContext) => {
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const api = ctx.api as HookApi | undefined;
    if (!api || !ctx.user?.id || ctx.session?.isSystem) return;
    const input = (ctx.input ?? {}) as Record<string, unknown>;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const ADMIN_IDENTITIES = ['platform_admin', 'org_owner', 'org_admin'];
    const byAdmin = ((ctx.session?.positions ?? []) as string[]).some((one) => ADMIN_IDENTITIES.includes(one));
    if (!byAdmin && refId(previous.owner_id) !== ctx.user.id) throw Object.assign(new Error(), { code: 'FORBIDDEN' });
    // Holds the project, and then the timesheet, until this change is saved: a booking takes them in the same order.
    const projectIds = [refId(previous.psa_project), refId(input.psa_project)].filter((id, i, all) => id !== '' && all.indexOf(id) === i).sort();
    for (const id of projectIds) await api.object('psa_project').find({ where: { id }, fields: ['id'], lockRows: true });
    const [held] = await api.object('psa_timesheet').find({ where: { id: previous.id }, fields: ['id', 'status'], lockRows: true });
    if (!held || held.status !== previous.status) throw Object.assign(new Error(), { code: 'CONCURRENT_UPDATE' });
    if (ctx.event === 'beforeDelete' || (held.status !== 'submitted' && held.status !== 'approved')) return;
    if (held.status === 'submitted' && input.status === 'draft') throw Object.assign(new Error(), { code: 'RECORD_LOCKED', reason: 'waiting' });
    const day = (value: unknown): unknown => (typeof value === 'string' ? value.slice(0, 10) : value ?? null);
    const same: Record<string, (value: unknown) => unknown> = { owner_id: refId, psa_project: refId, period_start: day, period_end: day };
    if (Object.keys(same).some((key) => key in input && same[key](input[key]) !== same[key](previous[key]))) {
      throw Object.assign(new Error(), { code: 'RECORD_LOCKED' });
    }
  },
};

export default timesheetTurn;

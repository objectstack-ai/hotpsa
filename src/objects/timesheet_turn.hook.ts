// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * Only the person changes their timesheet, whoever it is shared with, and who created it for them.
 * Of others, an administrator can still decide a submitted one that no approval is waiting for.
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
    FORBIDDEN: {
      message: 'A timesheet is changed only by the person whose hours it holds. Its approver approves or rejects it from their Inbox.',
      status: 403,
      reasons: {
        keeps_their_own: { message: 'Only the person and whoever created a timesheet delete it, or change its person, project or period. Ask them, or create another timesheet for the person.' },
      },
    },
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
    const day = (value: unknown): unknown => (typeof value === 'string' ? value.slice(0, 10) : value ?? null);
    const same: Record<string, (value: unknown) => unknown> = { owner_id: refId, psa_project: refId, period_start: day, period_end: day };
    const another = Object.keys(same).some((key) => key in input && same[key](input[key]) !== same[key](previous[key]));
    if (![refId(previous.owner_id), refId(previous.entered_by)].includes(ctx.user.id)) {
      const ADMIN_IDENTITIES = ['platform_admin', 'org_owner', 'org_admin'];
      if (!((ctx.session?.positions ?? []) as string[]).some((one) => ADMIN_IDENTITIES.includes(one))) throw Object.assign(new Error(), { code: 'FORBIDDEN' });
      if (another || ctx.event === 'beforeDelete') throw Object.assign(new Error(), { code: 'FORBIDDEN', reason: 'keeps_their_own' });
    }
    // Holds the project, and then the timesheet, until this change is saved: a booking takes them in the same order.
    const projectIds = [refId(previous.psa_project), refId(input.psa_project)].filter((id, i, all) => id !== '' && all.indexOf(id) === i).sort();
    for (const id of projectIds) await api.object('psa_project').find({ where: { id }, fields: ['id'], lockRows: true });
    const [held] = await api.object('psa_timesheet').find({ where: { id: previous.id }, fields: ['id', 'status'], lockRows: true });
    if (!held || held.status !== previous.status) throw Object.assign(new Error(), { code: 'CONCURRENT_UPDATE' });
    if (ctx.event === 'beforeDelete' || (held.status !== 'submitted' && held.status !== 'approved')) return;
    if (held.status === 'submitted' && input.status === 'draft') throw Object.assign(new Error(), { code: 'RECORD_LOCKED', reason: 'waiting' });
    if (another) throw Object.assign(new Error(), { code: 'RECORD_LOCKED' });
  },
};

export default timesheetTurn;

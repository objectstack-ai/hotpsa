// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * Only the person changes their timesheet, whoever it is shared with, and who created it for them.
 * Of others, an administrator can still decide a submitted one that no approval is waiting for. Nobody
 * approves their own, nor one they created.
 * One change of it at a time, so that one submission asks for one approval, and what was
 * submitted stays as it was. As the system, since the person may not edit the projects whose
 * rows it holds. What the platform writes holds the timesheet first too.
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
        keeps_their_own: { message: 'Only the person and whoever created a timesheet delete it, or change its person, project or period. Ask them.' },
        own_hours: { message: 'Nobody approves a timesheet of their own, or one they created for somebody else. Ask another administrator, or reject it so that it can be submitted again.' },
      },
    },
    RECORD_LOCKED: {
      message: 'This timesheet has been submitted, so its person, project and period cannot change.',
      status: 409,
      reasons: {
        holds_hours: { message: 'The person of a timesheet with hours on it cannot change. Delete the timesheet, and create one for the other person.' },
        move_first: { message: 'The hours of this timesheet get other rates on another project. Move the timesheet first, and submit it after that.' },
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
    const input = (ctx.input ?? {}) as Record<string, unknown>;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    if (!api) return;
    if (!ctx.user?.id || ctx.session?.isSystem) {
      // The approval writes the status, and the totals follow a restore on their own. The timesheet comes first here too. With another status
      // the amounts of the jobs follow, and the cost of the project before them: so the project is held before either.
      const [sheet] = await api.object('psa_timesheet').find({ where: { id: previous.id }, fields: ['id', 'psa_project'], lockRows: true });
      if (input.status !== undefined && input.status !== previous.status && refId(sheet?.psa_project)) {
        await api.object('psa_project').find({ where: { id: refId(sheet.psa_project) }, fields: ['id'], lockRows: true });
      }
      return;
    }
    const day = (value: unknown): unknown => (typeof value === 'string' ? value.slice(0, 10) : value ?? null);
    const same: Record<string, (value: unknown) => unknown> = { owner_id: refId, psa_project: refId, period_start: day, period_end: day };
    const another = Object.keys(same).some((key) => key in input && same[key](input[key]) !== same[key](previous[key]));
    if (![refId(previous.owner_id), refId(previous.entered_by)].includes(ctx.user.id)) {
      const ADMIN_IDENTITIES = ['platform_admin', 'org_owner', 'org_admin'];
      if (!((ctx.session?.positions ?? []) as string[]).some((one) => ADMIN_IDENTITIES.includes(one))) throw Object.assign(new Error(), { code: 'FORBIDDEN' });
      if (another || ctx.event === 'beforeDelete') throw Object.assign(new Error(), { code: 'FORBIDDEN', reason: 'keeps_their_own' });
    }
    // Holds the timesheet until this change is saved, and both projects when it moves, or the one when its status changes. ⛔ In the order that `time_entry_turn.hook.ts` names.
    const [held] = await api.object('psa_timesheet').find({ where: { id: previous.id }, fields: ['id', 'status', ...Object.keys(same)], lockRows: true });
    if (!held || held.status !== previous.status || Object.keys(same).some((key) => same[key](held[key]) !== same[key](previous[key]))) throw Object.assign(new Error(), { code: 'CONCURRENT_UPDATE' });
    const projectIds = [refId(held.psa_project), refId(input.psa_project)].filter((id, i, all) => id !== '' && all.indexOf(id) === i).sort();
    if (projectIds.length > 1 || (input.status !== undefined && input.status !== held.status)) for (const id of projectIds) await api.object('psa_project').find({ where: { id }, fields: ['id'], lockRows: true });
    if (ctx.event === 'beforeDelete') return;
    if (input.status === 'approved' && held.status !== 'approved' && [refId(previous.owner_id), refId(previous.entered_by)].includes(ctx.user.id)
      && ((ctx.session?.positions ?? []) as string[]).some((one) => ['platform_admin', 'org_owner', 'org_admin'].includes(one))) {
      throw Object.assign(new Error(), { code: 'FORBIDDEN', reason: 'own_hours' });
    }
    if (held.status === 'submitted' || held.status === 'approved') {
      if (held.status === 'submitted' && input.status === 'draft') throw Object.assign(new Error(), { code: 'RECORD_LOCKED', reason: 'waiting' });
      if (another) throw Object.assign(new Error(), { code: 'RECORD_LOCKED' });
      return;
    }
    // The approval would be asked for the amounts of before.
    if (input.status === 'submitted' && projectIds.length > 1) {
      const [hours] = await api.object('psa_time_entry').find({ where: { psa_timesheet: held.id }, fields: ['id'], top: 1 });
      if (hours) throw Object.assign(new Error(), { code: 'RECORD_LOCKED', reason: 'move_first' });
    }
    // Hours stay with who entered them, so that the approval goes on leaving them out.
    if ('owner_id' in input && refId(input.owner_id) !== refId(held.owner_id)) {
      const [hours] = await api.object('psa_time_entry').find({ where: { psa_timesheet: held.id }, fields: ['id'], top: 1 });
      if (hours) throw Object.assign(new Error(), { code: 'RECORD_LOCKED', reason: 'holds_hours' });
    }
  },
};

export default timesheetTurn;

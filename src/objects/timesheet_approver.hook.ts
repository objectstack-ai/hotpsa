// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * Who approves a timesheet: whoever manages the project when it is submitted. Empty when that is the
 * person themselves, or who entered the hours for them: then the flow asks the delivery leads.
 * As the system, since the person may not edit the project whose row it holds.
 */
const timesheetApprover: Hook = {
  name: 'timesheet_approver',
  object: 'psa_timesheet',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 110,
  runAs: 'system',
  description: 'Note who entered a timesheet, name the project manager as its approver when it is submitted, and nobody while it is a draft.',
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
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const pick = (key: string): string => refId(key in input ? input[key] : previous[key]);
    if (ctx.event === 'beforeInsert') input.entered_by = ctx.user?.id ?? null;
    if (input.status === previous.status && ctx.event === 'beforeUpdate') return;
    if (input.status !== 'submitted') {
      if (ctx.event === 'beforeInsert' || input.status === 'draft') input.approver = null;
      return;
    }
    // Holds the project until this is saved: a change of its manager comes either before it or after it.
    // ⛔ Hold no timesheet before it: a booking holds the project first, and the two would block each other.
    const projectId = pick('psa_project');
    const [project] = projectId
      ? await api.object('psa_project').find({ where: { id: projectId }, fields: ['id', 'project_manager'], lockRows: true })
      : [];
    const manager = refId(project?.project_manager);
    const own = [pick('owner_id') || (ctx.user?.id ?? ''), pick('entered_by')];
    input.approver = manager && !own.includes(manager) ? manager : null;
  },
};

export default timesheetApprover;

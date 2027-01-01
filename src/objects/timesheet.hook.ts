// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * A timesheet's name, one per person, project and period, no time on a closed, cancelled or
 * locked project, and the decision left to the approver. Runs as the caller.
 */
const timesheetStamps: Hook = {
  name: 'timesheet_stamps',
  object: 'psa_timesheet',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 100,
  refusals: {
    RECORD_LOCKED: {
      message: 'This timesheet cannot be changed on this project now.',
      status: 409,
      params: ['project'],
      reasons: {
        project_locked: { message: '{{project}} is locked, so this timesheet cannot be submitted. Keep it as a draft, or ask the project manager to untick Lock Time on the project.' },
        closed_takes_no_new: { message: '{{project}} is Closed, so it takes no new timesheets. Record the time on an open project.' },
        cancelled_takes_no_new: { message: '{{project}} is Cancelled, so it takes no new timesheets. Record the time on an open project.' },
        closed_no_submit: { message: '{{project}} is Closed, so this timesheet cannot be submitted. Keep it as a draft, or move it to an open project.' },
        cancelled_no_submit: { message: '{{project}} is Cancelled, so this timesheet cannot be submitted. Keep it as a draft, or move it to an open project.' },
      },
    },
    FORBIDDEN: { message: 'A timesheet is approved or rejected by its approver, from their Inbox, once it is submitted.', status: 403 },
    DUPLICATE_VALUE: {
      message: 'There is already a timesheet for this project and period. Add the hours to that one.',
      status: 409,
      params: ['timesheet'],
      reasons: {
        named: { message: 'There is already a timesheet for this project and period: {{timesheet}}. Add the hours to that one.' },
        keeps_their_own: { message: 'The person already has a timesheet for this project and period: {{timesheet}}. Only they and whoever created it enter hours there. Ask them to add the hours.' },
      },
    },
  },
  description: 'Fill an empty name, keep one timesheet per person, project and period, leave the decision to the approval, refuse a submission on a locked project, and take no timesheet onto a Closed or Cancelled project.',
  handler: async (ctx: HookContext) => {
    function refuse(
      message: string,
      code: string,
      status: number,
      userMessage: string = message,
    ): Error {
      const err = new Error(message) as Error & {
        code: string;
        status: number;
        userMessage: string;
      };
      err.code = code;
      err.status = status;
      err.userMessage = userMessage;
      return err;
    }
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const { input } = ctx;
    if (!input) return;
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const pick = (key: string): unknown => (key in input ? input[key] : previous[key]);

    const projectId = refId(pick('psa_project'));
    const periodStart = typeof pick('period_start') === 'string' ? String(pick('period_start')).slice(0, 10) : '';
    const periodEnd = typeof pick('period_end') === 'string' ? String(pick('period_end')).slice(0, 10) : '';
    const person = Boolean(ctx.user?.id) && !ctx.session?.isSystem;
    const submitting = person && input.status === 'submitted' && previous.status !== 'submitted';
    const moving = ctx.event === 'beforeUpdate' && 'psa_project' in input && projectId !== refId(previous.psa_project);
    const cleared = 'name' in input && (typeof input.name !== 'string' || input.name.trim() === '');
    const needsProject = ctx.event === 'beforeInsert' || 'psa_project' in input || 'period_start' in input || 'period_end' in input || cleared || submitting;
    const project = projectId && needsProject
      ? await api.object('psa_project').findOne({ where: { id: projectId }, fields: ['id', 'name', 'status', 'time_entry_locked'] })
      : null;

    const PROJECT_OVER: Record<string, string> = { closed: 'Closed', cancelled: 'Cancelled' };
    const over = person && project && typeof project.status === 'string' ? PROJECT_OVER[project.status] : undefined;
    if (over && (ctx.event === 'beforeInsert' || moving || submitting)) {
      const projectName = String(project?.name ?? 'This project');
      const fresh = ctx.event === 'beforeInsert' || moving;
      throw Object.assign(refuse(
        fresh
          ? `${projectName} is ${over}, so it takes no new timesheets. Record the time on an open project.`
          : `${projectName} is ${over}, so this timesheet cannot be submitted. Keep it as a draft, or move it to an open project.`,
        'RECORD_LOCKED',
        409,
      ), { reason: fresh ? (project?.status === 'closed' ? 'closed_takes_no_new' : 'cancelled_takes_no_new') : (project?.status === 'closed' ? 'closed_no_submit' : 'cancelled_no_submit'), params: { project: projectName } });
    }

    if (submitting && project && project.time_entry_locked === true) {
      throw Object.assign(refuse(
        `${String(project.name ?? 'This project')} is locked, so this timesheet cannot be submitted. Keep it as a draft, or ask the project manager to untick Lock Time on the project.`,
        'RECORD_LOCKED',
        409,
      ), { reason: 'project_locked', params: { project: String(project.name ?? 'This project') } });
    }

    const stamp = (projectName: unknown, start: string, end: string): string =>
      `${String(projectName ?? '')} · ${start}${end ? ` – ${end}` : ''}`.slice(0, 200);
    if (project && periodStart) {
      const name = pick('name');
      let fill = typeof name !== 'string' || name.trim() === '';
      if (!fill && ctx.event === 'beforeUpdate' && !('name' in input)
        && ('psa_project' in input || 'period_start' in input || 'period_end' in input)) {
        const day = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 10) : '');
        const before = moving
          ? await api.object('psa_project').findOne({ where: { id: refId(previous.psa_project) }, fields: ['id', 'name'] })
          : project;
        fill = before != null && previous.name === stamp(before.name, day(previous.period_start), day(previous.period_end));
      }
      if (fill) input.name = stamp(project.name, periodStart, periodEnd);
    }

    const status = input.status;
    if (person && (status === 'approved' || status === 'rejected') && status !== previous.status) {
      const ADMIN_IDENTITIES = ['platform_admin', 'org_owner', 'org_admin'];
      const positions = (ctx.session?.positions ?? []) as string[];
      if (!positions.some((p) => ADMIN_IDENTITIES.includes(p))) {
        throw refuse(
          'A timesheet is approved or rejected by its approver, from their Inbox, once it is submitted.',
          'FORBIDDEN',
          403,
        );
      }
    }

    const owner = refId(pick('owner_id')) || (ctx.user?.id ?? '');
    if (ctx.user?.id && owner && projectId && periodStart && (ctx.event === 'beforeInsert' || 'period_start' in input || 'psa_project' in input)) {
      const others = await api.object('psa_timesheet').find({
        where: { owner_id: owner, psa_project: projectId, period_start: periodStart },
        fields: ['id', 'name', 'owner_id', 'entered_by'],
        top: 2,
      });
      const clash = others.find((t) => t.id !== previous.id);
      if (clash) {
        const clashName = typeof clash.name === 'string' && clash.name !== '' ? `: ${clash.name}` : '';
        throw Object.assign(refuse(
          `There is already a timesheet for this project and period${clashName}. Add the hours to that one.`,
          'DUPLICATE_VALUE',
          409,
        ), clashName ? { reason: [refId(clash.owner_id), refId(clash.entered_by)].includes(ctx.user.id) ? 'named' : 'keeps_their_own', params: { timesheet: String(clash.name) } } : {});
      }
    }
  },
};

export default [timesheetStamps];

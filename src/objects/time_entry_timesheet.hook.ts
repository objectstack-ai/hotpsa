// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * `time_entry_timesheet` (as the caller) puts a line into the person's timesheet for that
 * project and week, creating a draft when there is none.
 */
const timeEntryTimesheet: Hook = {
  name: 'time_entry_timesheet',
  object: 'psa_time_entry',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 50,
  refusals: {
    VALIDATION_FAILED: {
      message: 'Pick the project the hours are for.',
      status: 400,
    },
    FORBIDDEN: {
      message: 'Hours can only be booked by people staffed on the project. Ask its project manager to add you.',
      status: 403,
      params: ['project'],
      reasons: {
        named: { message: 'Hours can only be booked by people staffed on the project "{{project}}". Ask its project manager to add you.' },
      },
    },
  },
  description: 'Put a line entered with its project and date into the person\'s timesheet for that project and week, creating a draft one when there is none.',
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
    const DAY_MS = 86400000;
    const api = ctx.api as HookApi | undefined;
    const input = ctx.input as Record<string, unknown> | undefined;
    if (!api || !input) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    if ('psa_timesheet' in input && refId(input.psa_timesheet)) return;

    let owner = ctx.user?.id ?? '';
    let projectId = refId(input.psa_project);
    let day = typeof input.entry_date === 'string' ? input.entry_date.slice(0, 10) : '';
    if (ctx.event === 'beforeUpdate') {
      if (!('psa_project' in input) && !('entry_date' in input)) return;
      const currentId = refId(previous.psa_timesheet);
      const current = currentId
        ? await api.object('psa_timesheet').findOne({
          where: { id: currentId },
          fields: ['id', 'owner_id', 'psa_project', 'period_start', 'period_end', 'status'],
        })
        : null;
      if (ctx.user?.id && (current?.status === 'submitted' || current?.status === 'approved')) return;
      if (!('psa_project' in input)) projectId = refId(previous.psa_project) || refId(current?.psa_project);
      if (!('entry_date' in input)) day = typeof previous.entry_date === 'string' ? previous.entry_date.slice(0, 10) : '';
      if (!projectId || !day) return;
      const from = typeof current?.period_start === 'string' ? current.period_start.slice(0, 10) : '';
      const to = typeof current?.period_end === 'string' ? current.period_end.slice(0, 10) : '';
      if (current && refId(current.psa_project) === projectId && from <= day && day <= to) return;
      owner = refId(current?.owner_id) || owner;
    } else if (!projectId) {
      throw refuse('Pick the project the hours are for.', 'VALIDATION_FAILED', 400);
    }
    if (!owner || !projectId || !day) return;

    const covering = await api.object('psa_timesheet').find({
      where: { owner_id: owner, psa_project: projectId, period_start: { $lte: day }, period_end: { $gte: day } },
      fields: ['id', 'period_start'],
      top: 5,
    });
    if (covering.length > 0) {
      const pick = covering.reduce((a, b) => (String(b.period_start ?? '') > String(a.period_start ?? '') ? b : a));
      input.psa_timesheet = pick.id;
      return;
    }

    const staffing = await api.object('psa_project_member').find({
      where: { psa_project: projectId, person: owner },
      fields: ['id'],
      top: 1,
    });
    if (staffing.length === 0) {
      const project = await api.object('psa_project').findOne({ where: { id: projectId }, fields: ['id', 'name'] });
      throw Object.assign(refuse(
        `Hours can only be booked by people staffed on the project${project?.name ? ` "${String(project.name)}"` : ''}. Ask its project manager to add you.`,
        'FORBIDDEN',
        403,
      ), project?.name ? { reason: 'named', params: { project: String(project.name) } } : {});
    }

    const at = Date.parse(`${day}T00:00:00Z`);
    if (!Number.isFinite(at)) return;
    const back = (new Date(at).getUTCDay() + 6) % 7;
    const monday = new Date(at - back * DAY_MS).toISOString().slice(0, 10);
    const sunday = new Date(at + (6 - back) * DAY_MS).toISOString().slice(0, 10);
    const sheet: Record<string, unknown> = { psa_project: projectId, period_start: monday, period_end: sunday, status: 'draft' };
    if (owner !== (ctx.user?.id ?? '')) sheet.owner_id = owner;
    const created = await api.object('psa_timesheet').insert(sheet) as Record<string, unknown> | null;
    if (created && created.id) input.psa_timesheet = created.id;
  },
};

export default timeEntryTimesheet;

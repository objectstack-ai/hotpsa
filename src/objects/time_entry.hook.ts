// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only with the HotPSA Exception.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * Three hooks on a time entry.
 *
 * `time_entry_turn` (as the system, since the person may not edit the staffing) lets one
 * booking at a time start a week, so that a week saved all at once gets one timesheet.
 * `time_entry_timesheet` (as the caller) puts a line into the person's timesheet for that
 * project and week, creating a draft when there is none.
 * `time_entry_costing` (as the system, since the person may not read the cost rate) copies
 * the rate card's rates once, keeps the amounts, and holds the entry to its timesheet.
 */
const timeEntryCosting: Hook = {
  name: 'time_entry_costing',
  object: 'psa_time_entry',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  priority: 100,
  runAs: 'system',
  refusals: {
    RECORD_LOCKED: { message: 'This timesheet has been submitted, so its hours cannot change. Send it back to Draft to correct them.', status: 409 },
    VALIDATION_FAILED: {
      message: 'The date {{day}} is outside this timesheet\'s period ({{from}} – {{to}}).',
      status: 400,
      params: ['day', 'from', 'to'],
      reasons: {
        project: { message: 'The project must be this timesheet\'s project.' },
      },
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
  description: 'Copy the rate card\'s rates on creation, keep cost and amount to bill, and keep entries inside an open timesheet.',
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
    const HOURS_PER_DAY = 8;
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    const round2 = (v: number): number => Math.round(v * 100) / 100;
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const input = (ctx.input ?? {}) as Record<string, unknown>;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const pick = (key: string): unknown => (key in input ? input[key] : previous[key]);
    const byPerson = Boolean(ctx.user?.id);

    const sheetId = refId(pick('psa_timesheet'));
    if (!sheetId) return;
    const sheet = await api.object('psa_timesheet').findOne({
      where: { id: sheetId },
      fields: ['id', 'owner_id', 'psa_project', 'period_start', 'period_end', 'status'],
    });
    if (!sheet) return;

    const fromId = refId(previous.psa_timesheet);
    const leaving = ctx.event === 'beforeUpdate' && fromId && fromId !== sheetId
      ? await api.object('psa_timesheet').findOne({ where: { id: fromId }, fields: ['id', 'status'] })
      : null;
    if (byPerson && [sheet.status, leaving?.status].some((s) => s === 'submitted' || s === 'approved')) {
      throw refuse(
        'This timesheet has been submitted, so its hours cannot change. Send it back to Draft to correct them.',
        'RECORD_LOCKED',
        409,
      );
    }
    if (ctx.event === 'beforeDelete') return;

    const sheetProject = refId(sheet.psa_project);
    if ('psa_project' in input && refId(input.psa_project) && refId(input.psa_project) !== sheetProject) {
      throw Object.assign(refuse(
        'The project must be this timesheet\'s project.',
        'VALIDATION_FAILED',
        400,
      ), { reason: 'project' });
    }
    if (sheetProject && refId(pick('psa_project')) !== sheetProject) input.psa_project = sheetProject;
    const sheetOwner = refId(sheet.owner_id);
    if (sheetOwner && refId(pick('owner_id')) !== sheetOwner) input.owner_id = sheetOwner;

    const day = typeof pick('entry_date') === 'string' ? String(pick('entry_date')).slice(0, 10) : '';
    const from = typeof sheet.period_start === 'string' ? sheet.period_start.slice(0, 10) : '';
    const to = typeof sheet.period_end === 'string' ? sheet.period_end.slice(0, 10) : '';
    if (day && from && to && (day < from || day > to)) {
      throw Object.assign(refuse(
        `The date ${day} is outside this timesheet's period (${from} – ${to}).`,
        'VALIDATION_FAILED',
        400,
      ), { params: { day, from, to } });
    }

    let costRate = num(previous.cost_rate);
    let billRate = num(previous.bill_rate);
    const moved = 'psa_timesheet' in input && refId(previous.psa_timesheet) !== '' && refId(previous.psa_timesheet) !== sheetId;
    if (ctx.event === 'beforeInsert' || moved) {
      const projectId = refId(sheet.psa_project);
      const person = refId(sheet.owner_id) || (ctx.user?.id ?? '');
      const staffing = projectId && person
        ? await api.object('psa_project_member').find({
          where: { psa_project: projectId, person },
          fields: ['id', 'rate_card', 'is_billable'],
          top: 1,
        })
        : [];
      if (staffing.length === 0) {
        if (byPerson) {
          const project = projectId
            ? await api.object('psa_project').findOne({ where: { id: projectId }, fields: ['id', 'name'] })
            : null;
          throw Object.assign(refuse(
            `Hours can only be booked by people staffed on the project${project?.name ? ` "${String(project.name)}"` : ''}. Ask its project manager to add you.`,
            'FORBIDDEN',
            403,
          ), project?.name ? { reason: 'named', params: { project: String(project.name) } } : {});
        }
        costRate = 0;
        billRate = 0;
      } else {
        const cardId = refId(staffing[0].rate_card);
        const card = cardId
          ? await api.object('psa_rate_card').findOne({ where: { id: cardId }, fields: ['id', 'cost_rate', 'bill_rate', 'unit'] })
          : null;
        const perUnit = card?.unit === 'day' ? HOURS_PER_DAY : 1;
        costRate = card ? num(card.cost_rate) / perUnit : 0;
        billRate = card && staffing[0].is_billable !== false ? num(card.bill_rate) / perUnit : 0;
      }
      input.cost_rate = round2(costRate);
      input.bill_rate = round2(billRate);
      costRate = round2(costRate);
      billRate = round2(billRate);
    }

    const hours = num(pick('hours'));
    input.cost_amount = round2(hours * costRate);
    input.bill_amount = round2(hours * billRate);
  },
};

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
    // Writing the staffing row holds it until this booking is saved. The next booking waits here,
    // and then finds the timesheet this one made. ⛔ The write names no field: a value read before
    // the wait would undo what a manager changed meanwhile.
    const staffing = await api.object('psa_project_member').find({
      where: { psa_project: projectId, person: owner },
      fields: ['id'],
      top: 1,
    });
    const own = staffing[0];
    if (own) await api.object('psa_project_member').update({ id: String(own.id) }, { where: { id: own.id } });
  },
};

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

export default [timeEntryTurn, timeEntryTimesheet, timeEntryCosting];

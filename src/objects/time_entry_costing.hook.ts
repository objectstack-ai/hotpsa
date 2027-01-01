// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * `time_entry_costing` (as the system, since the person may not read the cost rate) copies
 * the rate card's rates once, keeps the amounts, and holds the entry to its timesheet: an
 * entry is saved before the week is submitted, and is in it, or it is refused.
 */
const timeEntryCosting: Hook = {
  name: 'time_entry_costing',
  object: 'psa_time_entry',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete', 'beforeRestore', 'afterRestore'],
  priority: 100,
  runAs: 'system',
  refusals: {
    RECORD_LOCKED: {
      message: 'This timesheet has been submitted, so its hours cannot change. To correct them, recall it from its approval.',
      status: 409,
      reasons: {
        approved: { message: 'This timesheet has been approved, so its hours stay as they are.' },
        restored: { message: 'The timesheet of these hours now has another person, project or period, so they cannot be restored to it. Enter them again where they belong.' },
      },
    },
    CONCURRENT_UPDATE: {
      message: 'This time entry has just been changed somewhere else. Load it again, and repeat your change if it is still needed.',
      status: 409,
      reasons: {
        timesheet: { message: 'The timesheet for these hours has just been changed somewhere else, so they were not saved. Save them again.' },
      },
    },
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
        not_theirs: { message: 'Hours are entered and changed only by the person who worked them.' },
        keeps_their_own: { message: 'Only the person and whoever created a timesheet enter and change its hours. Ask them, or choose New Timesheet for Somebody Else under My Timesheets, and add the hours there. Somebody else then approves it.' },
        stays: { message: 'Hours move only to a timesheet of the same person that the same user created. Delete this entry, and enter the hours again where they belong.' },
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
    // Taken off a project that is being deleted: the platform keeps that project while it has timesheets, and says so.
    if (!api || ctx.referentialFieldClear === true) return;
    const input = (ctx.input ?? {}) as Record<string, unknown>;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const pick = (key: string): unknown => (key in input ? input[key] : previous[key]);
    const byPerson = Boolean(ctx.user?.id);

    const sheetId = refId(pick('psa_timesheet'));
    if (!sheetId) return;
    if (ctx.event === 'afterRestore') {
      // By now its timesheet is back too, or was there all along. One that was deleted in the same moment is not.
      if (await api.object('psa_timesheet').findOne({ where: { id: sheetId }, fields: ['id'] })) return;
      throw Object.assign(new Error(), { code: 'CONCURRENT_UPDATE', reason: 'timesheet' });
    }
    const fromId = ctx.event === 'beforeUpdate' ? refId(previous.psa_timesheet) : '';
    const sheetIds = [sheetId, fromId].filter((id, i, all) => id !== '' && all.indexOf(id) === i).sort();
    // Holds the timesheet until this entry is saved, and writes nothing to it: a submission comes before it or after it.
    // An entry that moves holds both, and then their projects. ⛔ In the order that `time_entry_turn.hook.ts` names.
    const held: Record<string, unknown>[] = [];
    for (const id of sheetIds) {
      held.push(...await api.object('psa_timesheet').find({
        where: { id },
        fields: ['id', 'owner_id', 'entered_by', 'psa_project', 'period_start', 'period_end', 'status'],
        lockRows: true,
      }));
    }
    const sheet = held.find((one) => one.id === sheetId);
    if (!sheet) {
      // An entry that is restored together with its timesheet comes first. `afterRestore` looks whether the timesheet followed.
      if (ctx.event === 'beforeDelete' || ctx.event === 'beforeRestore') return;
      throw Object.assign(new Error(), { code: 'CONCURRENT_UPDATE', reason: 'timesheet' });
    }
    const leaving = fromId !== sheetId ? held.find((one) => one.id === fromId) : undefined;
    const projectIds = held.map((one) => refId(one.psa_project)).filter((id, i, all) => id !== '' && all.indexOf(id) === i).sort();
    if (projectIds.length > 1) for (const id of projectIds) await api.object('psa_project').find({ where: { id }, fields: ['id'], lockRows: true });
    if (previous.id) {
      // While this waited, the entry may have moved to a timesheet that is not held here.
      const entry = await api.object('psa_time_entry').findOne({ where: { id: previous.id }, fields: ['id', 'psa_timesheet'] });
      if (!entry || refId(entry.psa_timesheet) !== refId(previous.psa_timesheet)) throw Object.assign(new Error(), { code: 'CONCURRENT_UPDATE' });
    }
    // Who created the timesheet for somebody else enters hours on it too, and the approval leaves them out.
    const mine = (one: Record<string, unknown>): boolean => [refId(one.owner_id), refId(one.entered_by)].includes(ctx.user?.id ?? '');
    if (byPerson && !ctx.session?.isSystem && [sheet, leaving].some((one) => one && !mine(one))) {
      const ADMIN_IDENTITIES = ['platform_admin', 'org_owner', 'org_admin'];
      const byAdmin = ((ctx.session?.positions ?? []) as string[]).some((one) => ADMIN_IDENTITIES.includes(one));
      throw Object.assign(new Error(), { code: 'FORBIDDEN', reason: byAdmin ? 'keeps_their_own' : 'not_theirs' });
    }
    const states = [sheet.status, leaving?.status];
    if (byPerson && states.includes('approved')) throw Object.assign(new Error(), { code: 'RECORD_LOCKED', reason: 'approved' });
    if (byPerson && states.includes('submitted')) throw Object.assign(new Error(), { code: 'RECORD_LOCKED' });
    // Hours stay with their person and with who entered them, so that the approval goes on leaving both out.
    const creator = refId(leaving?.entered_by);
    const another = leaving !== undefined && refId(leaving.owner_id) !== refId(sheet.owner_id);
    if (byPerson && (another || (creator && creator !== refId(leaving?.owner_id) && creator !== refId(sheet.entered_by)))) {
      throw Object.assign(new Error(), { code: 'FORBIDDEN', reason: 'stays' });
    }
    if (ctx.event === 'beforeDelete') return;
    if (ctx.event === 'beforeRestore') {
      // PLATFORM-GAP objectstack-ai/objectstack#48054: the totals of the timesheet follow a restore in a second step,
      // so a submission in that moment can come between the two.
      // It comes back as it was, so it has to fit the timesheet as that is now.
      const date = (value: unknown): string => (typeof value === 'string' ? value.slice(0, 10) : '');
      const fits = refId(input.owner_id) === refId(sheet.owner_id) && refId(input.psa_project) === refId(sheet.psa_project)
        && date(sheet.period_start) <= date(input.entry_date) && date(input.entry_date) <= date(sheet.period_end);
      if (!fits) throw Object.assign(new Error(), { code: 'RECORD_LOCKED', reason: 'restored' });
      return;
    }

    // A new day or project had its timesheet found before this hook, unless it was submitted then and is open again now.
    const unfound = ctx.event === 'beforeUpdate' && ('entry_date' in input || 'psa_project' in input) && !('psa_timesheet' in input);
    const sheetProject = refId(sheet.psa_project);
    if ('psa_project' in input && refId(input.psa_project) && refId(input.psa_project) !== sheetProject) {
      if (unfound) throw Object.assign(new Error(), { code: 'CONCURRENT_UPDATE' });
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
      if (unfound) throw Object.assign(new Error(), { code: 'CONCURRENT_UPDATE' });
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

export default timeEntryCosting;

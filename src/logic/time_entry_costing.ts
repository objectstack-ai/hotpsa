// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../objects/_hook-api.js';
import { roundToCent } from './money.js';
import { costOfAnHour } from './person_cost.js';
import { onlyState, refId } from './refs.js';
import { jobOfHours } from './time_entry_job.js';

/** What `time_entry_costing.hook.ts` does. */
export async function costTimeEntry(ctx: HookContext): Promise<void> {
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
  const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  /** An amount of money, rounded to the cent. Null when there is none. */
  const amount = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : roundToCent(Number(v)));
  const api = ctx.api as HookApi | undefined;
  // Taken off a project that is being deleted: the platform keeps that project while it has timesheets, and says so.
  if (!api || ctx.referentialFieldClear === true) return;
  const input = (ctx.input ?? {}) as Record<string, unknown>;
  const previous = (ctx.previous ?? {}) as Record<string, unknown>;
  /** The entry as it is stored: what somebody else saved while this waited is in it. */
  let stored = previous;
  const pick = (key: string): unknown => (key in input ? input[key] : stored[key]);
  const byPerson = Boolean(ctx.user?.id);
  // The timesheet is being saved, and holds itself.
  if (ctx.event === 'beforeUpdate' && onlyState(ctx)) return;

  const sheetId = refId(pick('psa_timesheet'));
  if (!sheetId) return;
  if (ctx.event === 'afterRestore') {
    // By now its timesheet is back too, or was there all along. One that was deleted in the same moment is not.
    const back = await api.object('psa_timesheet').findOne({ where: { id: sheetId }, fields: ['id', 'status'] });
    if (back) {
      const entry = { ...previous, ...input, ...((ctx.result as object | null) ?? {}) } as Record<string, unknown>;
      if (entry.timesheet_status !== back.status) await api.object('psa_time_entry').update({ id: String(entry.id), timesheet_status: back.status }, { where: { id: entry.id } });
      return;
    }
    throw Object.assign(new Error(), { code: 'CONCURRENT_UPDATE', reason: 'timesheet' });
  }
  if (ctx.event === 'beforeRestore' && refId(input.psa_project_job)
    && !(await api.object('psa_project_job').findOne({ where: { id: refId(input.psa_project_job) }, fields: ['id'] }))) {
    throw Object.assign(new Error(), { code: 'RECORD_LOCKED', reason: 'job_gone' });
  }
  const fromId = ctx.event === 'beforeUpdate' ? refId(previous.psa_timesheet) : '';
  const sheetIds = [sheetId, fromId].filter((id, i, all) => id !== '' && all.indexOf(id) === i).sort();
  // Holds the timesheet until this entry is saved, and writes nothing to it: a submission comes before it or after it.
  // An entry that moves holds both. Then the projects. ⛔ In the order that `time_entry_turn.hook.ts` names.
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
  // The project that the entry was on when this began counts too, if its timesheet has gone to another one since: the totals of its job there follow.
  const projectIds = [...held, previous].map((one) => refId(one.psa_project)).filter((id, i, all) => id !== '' && all.indexOf(id) === i).sort();
  // The totals reach a job before its project, and whoever changes that job holds the project first. New hours wait for theirs until all of them are
  // in (`time_entry_projects_turn`), so that imports over several projects take them in one order. Hours that come back are on no approved timesheet,
  // so no job changes with them, and their totals follow later.
  if (!['beforeInsert', 'beforeRestore'].includes(ctx.event) || projectIds.length > 1) for (const id of projectIds) await api.object('psa_project').find({ where: { id }, fields: ['id'], lockRows: true });
  if (previous.id) {
    // While this waited, the entry may have moved to a timesheet that is not held here. Or its timesheet went to another
    // project, and where the entry is to move was found for the project before.
    const entry = await api.object('psa_time_entry').findOne({
      where: { id: previous.id },
      fields: ['id', 'psa_timesheet', 'psa_project', 'owner_id', 'entry_date', 'hours', 'psa_project_job', 'not_billable', 'cost_rate', 'bill_rate'],
    });
    const elsewhere = leaving !== undefined && refId(entry?.psa_project) !== refId(previous.psa_project);
    if (!entry || refId(entry.psa_timesheet) !== refId(previous.psa_timesheet) || elsewhere) throw Object.assign(new Error(), { code: 'CONCURRENT_UPDATE' });
    stored = entry;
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

  // The job, and with it price and cost, is taken again with another project, job or day, and with nothing else (rule 3).
  const moved = leaving !== undefined || refId(stored.psa_project) !== sheetProject;
  const given = 'psa_project_job' in input ? refId(input.psa_project_job) : undefined;
  const storedDay = typeof stored.entry_date === 'string' ? stored.entry_date.slice(0, 10) : '';
  const again = ctx.event === 'beforeInsert' || moved || day !== storedDay || (given !== undefined && given !== refId(stored.psa_project_job));
  let costRate = amount(stored.cost_rate);
  // Correct Rate alone writes a price (`correct_rate.ts`). The platform drops one that anybody else sends, because the field is read-only.
  let billRate = amount(ctx.session?.isSystem && 'bill_rate' in input ? input.bill_rate : stored.bill_rate);
  const hours = num(pick('hours'));
  // Hours that were booked before a project was closed can be taken back, and no more are added.
  const more = ctx.event === 'beforeUpdate' && hours > num(stored.hours);
  if (again || more) {
    const project = sheetProject ? await api.object('psa_project').findOne({ where: { id: sheetProject }, fields: ['id', 'name', 'status'] }) : null;
    if (project && byPerson && !ctx.session?.isSystem && (project.status === 'closed' || project.status === 'cancelled')) {
      throw Object.assign(new Error(), { code: 'RECORD_LOCKED', reason: `project_${project.status}`, params: { project: String(project.name ?? '') } });
    }
    if (again && project) {
      // A job of the project before is none here.
      const chosen = given ?? (refId(stored.psa_project) === sheetProject ? refId(stored.psa_project_job) : '');
      const job = await jobOfHours(api, project, sheetOwner || (ctx.user?.id ?? ''), chosen, byPerson);
      const cost = await costOfAnHour(api, sheetOwner || (ctx.user?.id ?? ''), day, job);
      costRate = amount(cost.rate);
      billRate = amount(job?.bill_rate);
      input.psa_project_job = job ? job.id : null;
      input.cost_rate = costRate;
      input.cost_source = cost.source;
      input.bill_rate = billRate;
    }
  }
  if (ctx.event === 'beforeInsert' || 'not_billable' in input) input.not_billable = input.not_billable === true;
  // A copy, so that the job can sum its approved hours. `timesheet_state.hook.ts` keeps it in step.
  input.timesheet_status = sheet.status;

  // Without a cost the hours have none, which is not zero.
  input.cost_amount = costRate === null ? null : roundToCent(hours * costRate);
  input.bill_amount = roundToCent(hours * (billRate ?? 0));
}

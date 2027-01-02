// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { dayOf, isAdministrator, idOf, refusal } from './values.js';

type Row = Record<string, unknown>;
interface Api {
  object(name: string): {
    find(query: { where?: Row; fields?: string[]; limit?: number; lockRows?: boolean }): Promise<Row[]>;
    update(values: Row): Promise<unknown>;
  };
  transaction(work: () => Promise<void>): Promise<void>;
}
interface ActionContext {
  api: Api;
  recordId: string;
  user: { id: string };
  session?: { positions?: string[] };
}

/** What differs between a timesheet and an expense. `own`: the fields that name who never sends it back. */
interface Kind {
  object: string;
  own: string[];
  /** Its first day up to the one through which time is closed, or an empty text. */
  closedDay(api: Api, record: Row, closed: string): Promise<string>;
}

/**
 * Sends an approved record back to Draft with a reason. By who may approve it now: the project's manager or a project director, and with neither left
 * an administrator.
 *
 * ⛔ It holds the record, then the project, then the settings: the order that `time_entry_closed_day.hook.ts` names.
 */
async function sendBack(input: Row, ctx: ActionContext, kind: Kind): Promise<void> {
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (reason === '') throw refusal('VALIDATION_FAILED');
  if (reason.length > 1000) throw refusal('VALIDATION_FAILED', { reason: 'long' });
  const user = ctx.user.id;
  const positions = ctx.session?.positions ?? [];
  await ctx.api.transaction(async () => {
    const [record] = await ctx.api.object(kind.object).find({ where: { id: ctx.recordId }, fields: ['id', 'status', 'psa_project', ...kind.own], lockRows: true });
    const own = kind.own.map((field) => idOf(record[field]));
    if (own.includes(user)) throw refusal('FORBIDDEN', { reason: 'own' });
    const [project] = await ctx.api.object('psa_project').find({ where: { id: idOf(record.psa_project) }, fields: ['id', 'project_manager', 'status'], lockRows: true });
    const [settings] = await ctx.api.object('psa_settings').find({ fields: ['id', 'closed_through'], limit: 1, lockRows: true });
    const manager = idOf(project?.project_manager);
    if (manager !== user && !positions.includes('psa_delivery_lead')) {
      if (!isAdministrator(positions) || (manager !== '' && !own.includes(manager))) throw refusal('FORBIDDEN');
      const directors = await ctx.api.object('sys_user_position').find({ where: { position: 'psa_delivery_lead' }, fields: ['user_id'] });
      if (directors.some((one) => !own.includes(idOf(one.user_id)))) throw refusal('FORBIDDEN');
    }
    if (record.status !== 'approved') throw refusal('RECORD_LOCKED', { reason: 'status' });
    if (['closed', 'cancelled'].includes(String(project?.status))) throw refusal('RECORD_LOCKED', { reason: 'project' });
    const closed = dayOf(settings?.closed_through);
    const day = closed === '' ? '' : await kind.closedDay(ctx.api, record, closed);
    if (day !== '') throw refusal('RECORD_LOCKED', { params: { closed, day } });
    await ctx.api.object(kind.object).update({ id: record.id, status: 'draft', sent_back_reason: reason });
  });
}

/** What `send_back.action.ts` does. */
export async function sendBackTimesheet(input: Row, ctx: ActionContext): Promise<void> {
  await sendBack(input, ctx, {
    object: 'psa_timesheet',
    own: ['owner_id', 'entered_by'],
    async closedDay(api, sheet, closed) {
      const [entry] = await api.object('psa_time_entry').find({ where: { psa_timesheet: sheet.id, entry_date: { $lte: closed } }, fields: ['id', 'entry_date'], limit: 1 });
      return dayOf(entry?.entry_date);
    },
  });
}

/** What `send_back_expense.action.ts` does. */
export async function sendBackExpense(input: Row, ctx: ActionContext): Promise<void> {
  await sendBack(input, ctx, {
    object: 'psa_expense',
    own: ['owner_id'],
    async closedDay(api, expense, closed) {
      const [row] = await api.object('psa_expense').find({ where: { id: expense.id }, fields: ['id', 'expense_date'], limit: 1 });
      const day = dayOf(row?.expense_date);
      return day <= closed ? day : '';
    },
  });
}

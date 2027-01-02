// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';
import { CloseTime } from '../security/capabilities.js';

/**
 * Both actions hold the row of the settings while they write it, so that whoever books at that moment is saved before, or refused
 * after (`time_entry_closed_day.hook.ts`). They write as the system: the day is read-only for everybody.
 */
const HOLD = `
const date = (value) => (typeof value === 'string' ? value.slice(0, 10) : '');
const before = (day) => new Date(Date.parse(day + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
await ctx.api.transaction(async () => {
  const [settings] = await ctx.api.object('psa_settings').find({ where: { id: ctx.recordId }, fields: ['id', 'closed_through'], lockRows: true });
  const closed = date(settings.closed_through);
`;
const CHANGED = { message: 'Time has just been closed or opened by somebody else. Load the page again, and look at the day before you go on.', status: 409 };
const body = (source: string) => ({ language: 'js' as const, capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const], source: `${HOLD}${source}});\n` });

/** What is not approved yet of the weeks that begin by the chosen day, which the dialog writes into it. */
const WAITING = encodeURIComponent(JSON.stringify({ status: { $in: ['draft', 'submitted', 'rejected'] }, period_start: { $lte: 'DAY' } })).replace('DAY', '${param.day}');

/** Close time through a day. Above the day stands what is not approved up to it: it can still be, but not changed. */
export const CloseTimeAction: Action = {
  name: 'close_time',
  label: 'Close Time',
  objectName: 'psa_settings',
  icon: 'calendar-check',
  type: 'script',
  locations: ['record_page'],
  variant: 'primary',
  requiredPermissions: [CloseTime.name],
  description: 'Up to and including the day you choose, nobody adds, changes, moves or deletes hours or expenses any more. The timesheets below begin by that day and are not approved yet. Open expenses are not among them and are not counted: look at them first, under All Expenses in the view Not Approved Yet. All of them can still be submitted, approved or rejected.',
  params: [
    { name: 'day', label: 'Close Through', type: 'date', required: true, helpText: 'Yesterday at the latest.' },
    // Filled in by the answer, and required: so nobody closes before the list is there.
    { name: 'waiting', label: 'Timesheets Not Approved Yet', type: 'number', required: true },
  ],
  preflight: {
    read: {
      url: `/api/v1/data/psa_timesheet?filter=${WAITING}&sort=period_start&expand=owner_id&limit=200`,
    },
    fields: [
      {
        path: 'records', label: 'The oldest first', format: 'table',
        columns: [
          { path: 'owner_id.name', label: 'Person' },
          { path: 'name', label: 'Timesheet', recordLink: { object: 'psa_timesheet', recordId: 'id' } },
          { path: 'status', label: 'Status' },
          { path: 'total_hours', label: 'Hours' },
        ],
      },
    ],
    seed: [{ param: 'waiting', path: 'total' }],
  },
  submitText: 'Close Time',
  refusals: {
    VALIDATION_FAILED: {
      message: 'Time can be closed through yesterday at the latest.',
      status: 400,
      reasons: {
        earlier: { message: 'Time is already closed through {{closed}}. To open days again, choose Open Time Again.' },
      },
      params: ['closed'],
    },
  },
  body: body(`
  const day = date(input.day);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: ctx.timezone }).format(new Date());
  if (day === '' || day >= today) throw Object.assign(new Error(), { code: 'VALIDATION_FAILED' });
  if (closed !== '' && day <= closed) throw Object.assign(new Error(), { code: 'VALIDATION_FAILED', reason: 'earlier', params: { closed } });
  await ctx.api.object('psa_settings').update({ id: settings.id, closed_through: day });
`),
  successMessage: 'Time is closed.',
  refreshAfter: true,
};

/** Open closed days again, for as long as a correction takes. The dialog names the first and the last of them. */
export const OpenTimeAgainAction: Action = {
  name: 'open_time_again',
  label: 'Open Time Again',
  objectName: 'psa_settings',
  icon: 'calendar-x',
  type: 'script',
  locations: ['record_page'],
  requiredPermissions: [CloseTime.name],
  visible: P`has(record.closed_through) && record.closed_through != null`,
  description: 'Everybody can add, change and delete hours and expenses on these days again, until you close time once more.',
  params: [
    { name: 'from', label: 'First Day That Opens Again', type: 'date', required: true },
    { name: 'through', label: 'Last Day That Opens Again', type: 'date', required: true },
  ],
  preflight: {
    read: { url: '/api/v1/data/psa_settings/${ctx.recordId}' },
    path: 'record',
    fields: [{ path: 'closed_through', label: 'Time is closed through', format: 'text' }],
    seed: [{ param: 'through', path: 'closed_through' }],
  },
  submitText: 'Open These Days Again',
  refusals: {
    CONCURRENT_UPDATE: CHANGED,
    VALIDATION_FAILED: {
      message: 'Time is closed through {{closed}}. The first day that opens again must be that day or an earlier one.',
      status: 400,
      params: ['closed'],
    },
  },
  body: body(`
  if (closed === '' || date(input.through) !== closed) throw Object.assign(new Error(), { code: 'CONCURRENT_UPDATE' });
  const from = date(input.from);
  if (from === '' || from > closed) throw Object.assign(new Error(), { code: 'VALIDATION_FAILED', params: { closed } });
  await ctx.api.object('psa_settings').update({ id: settings.id, closed_through: before(from) });
`),
  successMessage: 'The days are open again.',
  refreshAfter: true,
};

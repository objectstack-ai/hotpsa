// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';

/**
 * Send an approved timesheet back to Draft, with a reason, while none of its hours is on a closed day and its project is not over:
 * on a Closed one it could never be submitted again. By who may approve it now:
 * the project's manager or a project director, and with neither left an administrator. Never by the person whose hours they are, or
 * who entered them.
 *
 * ⛔ It holds the timesheet, then the project, then the settings: the order that `time_entry_closed_day.hook.ts` names. So time is not closed, and
 * the project gets no other manager, between the look and the write.
 */
export const SendBackAction: Action = {
  name: 'send_back',
  label: 'Send Back',
  objectName: 'psa_timesheet',
  icon: 'undo-2',
  type: 'script',
  locations: ['record'],
  visible: P`has(record.status) && record.status == "approved"
    && has(record.owner_id) && record.owner_id != current_user.id
    && (!has(record.entered_by) || record.entered_by != current_user.id)
    && ((has(record.approver) && record.approver == current_user.id)
      || current_user.positions.exists(p, p in ["psa_delivery_lead", "platform_admin", "org_owner", "org_admin"]))`,
  description: 'The timesheet goes back to Draft, and its hours no longer count until it is approved again. The person is told why.',
  params: [
    { name: 'reason', label: 'Reason', type: 'textarea', required: true },
  ],
  submitText: 'Send Back',
  refusals: {
    VALIDATION_FAILED: {
      message: 'Say why you send it back.',
      status: 400,
      reasons: {
        long: { message: 'The reason is longer than 1,000 characters. Say it in fewer words.' },
      },
    },
    FORBIDDEN: {
      message: 'Only the project\'s manager or a project director sends this timesheet back.',
      status: 403,
      reasons: {
        own: { message: 'Nobody sends back their own hours, or those that they entered for somebody else. Ask a project director.' },
      },
    },
    RECORD_LOCKED: {
      message: 'Time is closed through {{closed}}, and this timesheet has hours on {{day}}, so it stays approved. A project accountant can open that day again.',
      status: 409,
      params: ['closed', 'day'],
      reasons: {
        project: { message: 'The project is Closed or Cancelled and takes no timesheets any more, so this one stays approved.' },
        status: { message: 'Only an approved timesheet is sent back. Load the page again to see what became of this one.' },
      },
    },
  },
  body: {
    language: 'js',
    capabilities: ['api.read', 'api.write', 'api.transaction'],
    source: `
const refuse = (code, more) => Object.assign(new Error(), { code }, more);
const refId = (value) => (typeof value === 'string' ? value : value && typeof value.id === 'string' ? value.id : '');
const date = (value) => (typeof value === 'string' ? value.slice(0, 10) : '');
const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
if (reason === '') throw refuse('VALIDATION_FAILED');
if (reason.length > 1000) throw refuse('VALIDATION_FAILED', { reason: 'long' });
const user = ctx.user.id;
const positions = (ctx.session && ctx.session.positions) || [];
await ctx.api.transaction(async () => {
  const [sheet] = await ctx.api.object('psa_timesheet').find({ where: { id: ctx.recordId }, fields: ['id', 'status', 'owner_id', 'entered_by', 'psa_project'], lockRows: true });
  const own = [refId(sheet.owner_id), refId(sheet.entered_by)];
  if (own.includes(user)) throw refuse('FORBIDDEN', { reason: 'own' });
  const [project] = await ctx.api.object('psa_project').find({ where: { id: refId(sheet.psa_project) }, fields: ['id', 'project_manager', 'status'], lockRows: true });
  const [settings] = await ctx.api.object('psa_settings').find({ fields: ['id', 'closed_through'], limit: 1, lockRows: true });
  const manager = refId(project && project.project_manager);
  if (manager !== user && !positions.includes('psa_delivery_lead')) {
    const admin = positions.some((one) => ['platform_admin', 'org_owner', 'org_admin'].includes(one));
    if (!admin || (manager !== '' && !own.includes(manager))) throw refuse('FORBIDDEN');
    const directors = await ctx.api.object('sys_user_position').find({ where: { position: 'psa_delivery_lead' }, fields: ['user_id'] });
    if (directors.some((one) => !own.includes(refId(one.user_id)))) throw refuse('FORBIDDEN');
  }
  if (sheet.status !== 'approved') throw refuse('RECORD_LOCKED', { reason: 'status' });
  if (project && ['closed', 'cancelled'].includes(project.status)) throw refuse('RECORD_LOCKED', { reason: 'project' });
  const closed = date(settings && settings.closed_through);
  if (closed !== '') {
    const [entry] = await ctx.api.object('psa_time_entry').find({ where: { psa_timesheet: sheet.id, entry_date: { $lte: closed } }, fields: ['id', 'entry_date'], limit: 1 });
    if (entry) throw refuse('RECORD_LOCKED', { params: { closed, day: date(entry.entry_date) } });
  }
  await ctx.api.object('psa_timesheet').update({ id: sheet.id, status: 'draft', sent_back_reason: reason });
});
`,
  },
  successMessage: 'Timesheet {{ record.name }} is back in Draft.',
  refreshAfter: true,
};

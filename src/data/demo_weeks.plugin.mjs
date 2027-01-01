// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

/**
 * The demo people submit the weeks that are to wait, and the project manager rejects one. Rows that are loaded ask for no approval, so this
 * happens once they are in: each step as the person, with their own rights, through every hook and the approval of the app.
 *
 * Only `pnpm dev` loads this, and no build holds it. A week that was submitted once is left alone, whatever became of it.
 */
const REASON = 'You were in the clinic on Thursday too. Please add those hours.';

/** @param {any} ctx */
const decideWeeks = async (ctx) => {
  const data = ctx.getService('objectql');
  const metadata = ctx.getService('metadata');
  const system = { context: { isSystem: true } };
  const first = async (object, where) => (await data.find(object, { where, limit: 1 }, system))[0];
  const as = async (userId) => {
    const member = await first('sys_member', { user_id: userId });
    const positions = (await data.find('sys_user_position', { where: { user_id: userId } }, system)).map((one) => one.position);
    const held = await Promise.all(positions.map((name) => metadata.get('position', name)));
    return { userId, tenantId: member?.organization_id, positions, permissions: held.flatMap((one) => one?.permissionSets ?? []) };
  };
  const drafts = await data.find('psa_timesheet', { where: { status: 'draft' } }, system);
  for (const { id, owner_id } of drafts.filter((one) => /^demo_(waits|rejected)_/.test(one.id)).sort((a, b) => a.id.localeCompare(b.id))) {
    if (await first('sys_approval_request', { object_name: 'psa_timesheet', record_id: id })) continue;
    await data.update('psa_timesheet', { id, status: 'submitted' }, { context: await as(owner_id) });
    if (!id.startsWith('demo_rejected_')) continue;
    const { approver } = await first('psa_timesheet', { id });
    const request = await first('sys_approval_request', { object_name: 'psa_timesheet', record_id: id, status: 'pending' });
    await ctx.getService('approvals').decide(request.id, { decision: 'reject', actorId: approver, comment: REASON }, await as(approver));
  }
};

export default {
  name: 'app.objectstack.hotpsa.demo-weeks',
  version: '1.0.0',
  dependencies: ['plugin.app.app.objectstack.hotpsa'],
  init: async () => {},
  start: async (ctx) => {
    ctx.hook('app:seeded', async () => {
      // It comes once for each package that loads rows, and the demo is one beside the app.
      if (ctx.getService('seed-settlement').snapshot().inFlight > 0) return;
      await decideWeeks(ctx).then(
        () => ctx.logger.info('The demo weeks are in.'),
        (error) => ctx.logger.warn(`The demo weeks could not all be submitted: ${error.message}`),
      );
    });
  },
};

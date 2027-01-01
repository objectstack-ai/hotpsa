import { defineStack } from '@objectstack/spec';
import config from '../../objectstack.config';

/** The app with a rule that a customer adds, which hands a project over as the system: the notes of a customer say which one, and to whom. */
export default defineStack({
  ...config,
  actions: [], // they stand in their objects by now
  hooks: [
    ...(config.hooks ?? []),
    {
      name: 'own_hand_over',
      object: 'psa_customer',
      events: ['afterUpdate'],
      runAs: 'system',
      handler: async (ctx) => {
        const [id, project_manager] = String((ctx.input as { notes?: string }).notes ?? '').split(' ');
        if (project_manager) await ctx.api!.object('psa_project').update({ id, project_manager }, { where: { id } });
      },
    },
  ],
});

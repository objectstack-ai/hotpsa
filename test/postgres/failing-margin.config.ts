import { defineStack } from '@objectstack/spec';
import config from '../../objectstack.config';

/** The app with a rule that a customer adds, which refuses to save the margin of every project whose name begins with "Broken". */
export default defineStack({
  ...config,
  actions: [], // they stand in their objects by now
  hooks: [
    ...(config.hooks ?? []),
    {
      name: 'own_refusal',
      object: 'psa_project_cost',
      events: ['beforeUpdate'],
      handler: async (ctx) => {
        if (String((ctx.previous as { name?: string } | undefined)?.name ?? '').startsWith('Broken')) throw new Error('Refused by a rule of the customer.');
      },
    },
  ],
});

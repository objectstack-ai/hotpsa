import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import config from './objectstack.config.js';

/** A project and the staffing of its manager are one thing: here the staffing is refused, as by a rule that a customer adds. */
let stack: VerifyStack;
let admin: string;
let open = false;
beforeAll(async () => {
  // As the build ships them: `bootStack` cannot run the code in `src/logic/` from its source.
  const { hooks, actions, jobs, objects } = JSON.parse(await readFile('dist/objectstack.json', 'utf8'));
  stack = await bootStack({
    ...config,
    actions,
    jobs,
    objects,
    hooks: [
      ...hooks,
      { name: 'staffing_closed', object: 'psa_project_member', events: ['beforeInsert', 'beforeDelete'], handler: async () => { if (!open) throw new Error('Staffing is closed.'); } },
    ],
  });
  admin = await stack.signIn();
}, 120_000);
afterAll(async () => { await stack?.stop(); });

it('a project whose manager cannot be staffed is not created, and one that cannot be handed over keeps its manager', async () => {
  const me = String((await stack.contextFor(admin)).userId);
  const other = String((await stack.contextFor(await stack.signUp('other@psa.test', undefined, 'Other'))).userId);
  const make = (name: string) => stack.hooks.run('psa_project', 'insert', { name, kind: 'internal', project_manager: me }, { as: admin });
  await expect(make('Half made')).rejects.toThrow(/Staffing is closed/);
  expect(await stack.rows('psa_project', { name: 'Half made' })).toEqual([]);

  open = true;
  const { id } = await make('Whole');
  open = false;
  await expect(stack.hooks.run('psa_project', 'update', { id, name: 'Changed', project_manager: other }, { as: admin })).rejects.toThrow(/Staffing is closed/);
  expect((await stack.rows('psa_project', { id }))[0]).toMatchObject({ name: 'Whole', project_manager: me, team_members: [me] });
  expect(await stack.rows('psa_project_member', { psa_project: id })).toMatchObject([{ person: me, responsibility: 'project_manager' }]);
});

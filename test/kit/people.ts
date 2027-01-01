import { expectOk, type RunningApp, type User } from './app';

/** Somebody who holds a position, as an administrator assigns it, with their user id. */
export interface Person {
  user: User;
  id: string;
}

export const people = async (app: RunningApp, count: number, position: string): Promise<Person[]> => {
  const users = await app.users(count);
  return Promise.all(
    users.map(async (user) => {
      const [{ id }] = await app.database.query<{ id: string }>(`select id from sys_user where email = '${user.email}'`);
      expectOk(await app.owner.call('POST', '/data/sys_user_position', { user_id: id, position }), `assign ${position}`);
      return { user, id };
    }),
  );
};

/** Somebody of Finance, who keeps the rate cards of an app: one for each, made when the first card is asked for. */
const keepers = new WeakMap<RunningApp['database'], Promise<Person[]>>();

/** What an hour costs and is billed at. */
export const rateCard = async (app: RunningApp, name: string) => {
  if (!keepers.has(app.database)) keepers.set(app.database, people(app, 1, 'psa_finance'));
  const [keeper] = await keepers.get(app.database)!;
  return keeper.user.create('psa_rate_card', { name, seniority: 'senior', unit: 'hour', cost_rate: 50, bill_rate: 100 });
};

/** A project that is under way, with its manager and the people staffed on it. An hour costs 50 and is billed at 100. */
export const staffedProject = async (app: RunningApp, manager: Person, team: Person[], name: string) => {
  const card = await rateCard(app, `${name} card`);
  const customer = await manager.user.create('psa_customer', { name: `${name} customer` });
  const project = await manager.user.create('psa_project', {
    name, psa_customer: customer.id, kind: 'delivery', billing_type: 'time_and_materials', project_manager: manager.id, planned_revenue: 10000,
  });
  // The manager is on the staffing from the start; only their rate card is missing.
  const [{ id }] = await app.database.query<{ id: string }>(`select id from psa_project_member where psa_project = '${project.id}'`);
  expectOk(await manager.user.call('PATCH', `/data/psa_project_member/${id}`, { rate_card: card.id }), 'give the manager a rate card');
  for (const person of team) {
    await manager.user.create('psa_project_member', { psa_project: project.id, person: person.id, responsibility: 'consultant', rate_card: card.id });
  }
  expectOk(await manager.user.call('PATCH', `/data/psa_project/${project.id}`, { status: 'active' }), 'start the project');
  return project;
};

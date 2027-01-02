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

/** Somebody of Finance, who keeps the rate cards and the people of an app: one for each, made when the first is asked for. */
const keepers = new WeakMap<RunningApp['database'], Promise<Person[]>>();
const keeperOf = async (app: RunningApp): Promise<User> => {
  if (!keepers.has(app.database)) keepers.set(app.database, people(app, 1, 'psa_finance'));
  return (await keepers.get(app.database)!)[0].user.at(app.origin);
};

/** What an hour usually costs and is billed at. */
export const rateCard = async (app: RunningApp, name: string, price = { cost_rate: 50, bill_rate: 100 }) =>
  (await keeperOf(app)).create('psa_rate_card', { name, ...price });

/** Puts somebody in People, or changes what stands there about them. Only who is there can be put on a job and book hours. */
export const inPeople = async (app: RunningApp, person: Person, data: Record<string, unknown> = {}): Promise<{ id: string }> => {
  const keeper = await keeperOf(app);
  const [there] = await app.database.query<{ id: string }>(`select id from psa_person where "user" = '${person.id}'`);
  if (!there) return keeper.create('psa_person', { user: person.id, ...data });
  if (Object.keys(data).length > 0) expectOk(await keeper.call('PATCH', `/data/psa_person/${there.id}`, data), 'change somebody in People');
  return there;
};

/** Adds a job to a project, and returns its id. An hour costs 50 and is billed at 100, unless another rate card is given. */
export const addJob = async (app: RunningApp, manager: Person, project: string, name: string, data: Record<string, unknown> = {}): Promise<string> =>
  (await manager.user.create('psa_project_job', { psa_project: project, rate_card: data.rate_card ?? (await rateCard(app, `${name} card`)).id, name, ...data })).id;

/** Puts somebody on a job, on the row that they already have without one if there is such a row. */
export const putOnJob = async (app: RunningApp, manager: Person, project: string, person: Person, job: string): Promise<string> => {
  await inPeople(app, person);
  const [row] = await app.database.query<{ id: string }>(`select id from psa_project_member where psa_project = '${project}' and person = '${person.id}' and psa_project_job is null`);
  if (!row) return (await manager.user.create('psa_project_member', { psa_project: project, person: person.id, responsibility: 'consultant', psa_project_job: job })).id;
  expectOk(await manager.user.call('PATCH', `/data/psa_project_member/${row.id}`, { psa_project_job: job }), 'put somebody on a job');
  return row.id;
};

/** A project that is under way, with its manager and the people who are on its one job, `job`. An hour costs 50 and is billed at 100. */
export const staffedProject = async (app: RunningApp, manager: Person, team: Person[], name: string) => {
  const customer = await manager.user.create('psa_customer', { name: `${name} customer` });
  const project = await manager.user.create('psa_project', {
    name, psa_customer: customer.id, kind: 'delivery', billing_type: 'time_and_materials', project_manager: manager.id, planned_revenue: 10000,
  });
  const job = await addJob(app, manager, project.id, `${name} job`);
  // The manager is on the staffing from the start; only their job is missing.
  for (const person of [manager, ...team]) await putOnJob(app, manager, project.id, person, job);
  expectOk(await manager.user.call('PATCH', `/data/psa_project/${project.id}`, { status: 'active' }), 'start the project');
  return { ...project, job };
};

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import config from './objectstack.config.js';
import * as apps from './src/apps/index.js';
import * as objects from './src/objects/index.js';
import { translationBundle } from './src/translations/index.js';

// Boots THIS project (its objects, its plugins, the services it requires) on
// the real ObjectStack engine, in this process, with an in-memory database and
// no server port, then asserts on what the engine does. Nothing is mocked: a
// write through `stack.hooks.run` takes the same path as a write over the REST
// API, through validation, the permission checks and every hook the app binds,
// and `stack.apiAs` calls the same HTTP routes the Console calls.
//
// The same handle runs a flow (`stack.flows.run`), an action
// (`stack.actions.run`), a validation pass without writing (`stack.validate`),
// seeds fixtures (`stack.seed`) and reads rows as a given user (`stack.rows`).
// The README of `@objectstack/verify` (in node_modules) documents each one.
//
// Address an object you add by the definition it is imported as
// (`Invoice.name`), never by a typed-out string: its name carries this
// project's namespace.
describe('the project boots and serves what src/ holds', () => {
  let stack: VerifyStack;
  let admin: string;

  /** The names a `src/` directory's index.ts exports: none in a new project. */
  const exported = (barrel: object) =>
    Object.values(barrel as Record<string, { name: string }>).map((item) => item.name).sort();

  /** What `path` answers the admin, out of its `data` envelope when it has one. */
  const read = async (path: string) => {
    const res = await stack.apiAs(admin, 'GET', path);
    expect(res.status, path).toBe(200);
    const body = await res.json();
    return body?.data ?? body;
  };

  /** The names of this project's own items of a type; the platform's are left out. */
  const served = async (type: 'app' | 'object') => {
    const items: { name: string; _packageId?: string }[] = (await read(`/meta/${type}`)).items;
    return items.filter((item) => item._packageId === config.manifest?.id).map((item) => item.name).sort();
  };

  beforeAll(async () => {
    stack = await bootStack(config, { artifact: 'dist/objectstack.json' });
    // The development admin the stack seeds: a bearer token to act as.
    admin = await stack.signIn();
  });

  afterAll(async () => {
    await stack?.stop();
  });

  // Both lists are empty until you add something, and still match once you do:
  // an object or an app that src/ exports and the stack does not serve, or the
  // other way round, fails here.
  it('serves the objects and the app that src/ exports, and no others of its own', async () => {
    expect(await served('object')).toEqual(exported(objects));
    expect(await served('app')).toEqual(exported(apps));
  });

  // An object that is not in this list yet fails here: the table in src/objects/index.ts says which colour its family has.
  it('serves every object in the colour of its family', async () => {
    const items: { name: string; color?: string; _packageId?: string }[] = (await read('/meta/object')).items;
    const own = items.filter((item) => item._packageId === config.manifest?.id);
    expect(Object.fromEntries(own.map((item) => [item.name, item.color]))).toEqual({
      psa_project: 'teal',
      psa_project_job: 'teal',
      psa_person: 'purple',
      psa_project_member: 'purple',
      psa_time_entry: 'orange',
      psa_timesheet: 'orange',
      psa_person_week: 'orange',
      psa_week_row: 'orange',
      psa_settings: 'orange',
      psa_customer: 'blue',
      psa_contact: 'blue',
      psa_rate_card: 'green',
      psa_rate_change: 'green',
      psa_person_cost: 'green',
      psa_project_cost: 'green',
      psa_job_cost: 'green',
      psa_expense: 'green',
    });
  });

  it("shows the project's name in every language src/translations/ holds", async () => {
    const id = config.manifest?.id ?? '';
    for (const [language, texts] of Object.entries(translationBundle)) {
      const { translations } = await read(`/i18n/translations/${language}`);
      expect(translations?.packages?.[id]?.name, language).toBe(texts?.packages?.[id]?.name);
    }
  });
});

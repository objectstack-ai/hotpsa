# Test kit

Runs the built app the way a customer does (production mode, PostgreSQL, over HTTP) for what `bootStack` cannot show: what happens when several people
act at the same moment, and what a person sees in a browser.

```bash
docker run -d --name hotpsa-test -p 127.0.0.1:5435:5432 -e POSTGRES_PASSWORD=test postgres:17
export TEST_POSTGRES_URL=postgres://postgres:test@localhost:5435/postgres

pnpm test:postgres                      # test/postgres
pnpm exec playwright install chromium   # once
pnpm test:browser                       # test/browser
```

`pnpm test:postgres` builds the app once. Each test file starts an app of its own on a new database. Both are removed at the end, also when the run is interrupted. ⛔ No file may count on
another one. Files that are not about races run side by side: `vitest.postgres.config.ts` names them.

```ts
const app = await startApp('objectstack.config.ts');       // build, start, register the administrator
const [agent] = await app.users(1, 'psa_…');            // signed-in people who hold this permission set
const answer = await agent.call('GET', '/data/psa_…'); // over HTTP, with this person's own session
await app.stop();
```

- `app.owner` is the administrator: prepare data as the owner, ⛔ never do the work under test as the owner.
- `startApp(config, { into: 'test/postgres/host.config.ts' })` installs the app into a server that runs already, as a customer does from the marketplace.
- A config file under `test/` is built from a file beside the app's own, because the build looks for `src/logic/` there. The kit writes and removes it.
- The code in `src/logic/` becomes part of the app only in the build. So `pnpm test` builds first, and a test that uses `bootStack` boots what was built:
  `bootStack(config, { artifact: 'dist/objectstack.json' })`.
- Nobody has more than 24 hours on a day, over all projects. In a file whose tests share their people, `daysOfEachTest()` gives each test weeks of its own.
- To show what happens when several do the same at once, send the calls of many people in one `Promise.all`. Two callers miss most races.
- `await app.startAnother()` starts a second server on the same build and database.
- `app.serverLog()` is what the servers printed: look there when a call fails and its answer does not say why.
- `app.database.query` reads the database directly. ⛔ Never write through it.
- A test that fails once and passes again is a finding, not noise: note the commit on a card before you run it again.

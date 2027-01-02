# HotPSA — Agent Instructions

Single source of truth for every AI coding agent working on HotPSA. `.github/copilot-instructions.md` only points here. A new working rule is
written here first, by a pull request.

## Project Context

This is an **ObjectStack** application — a metadata-driven low-code project
that defines business objects, views, automations, and AI agents in TypeScript.

- **Entry point:** `objectstack.config.ts` (uses `defineStack()`)
- **Spec package:** `@objectstack/spec` (Zod-first schemas and types)

Project kind: product

### Rules of this product

- **No dependency on HotCRM or any other app.** HotPSA installs and works alone; an integration is a separate package.
- **Every object, position and permission set carries the `psa_` prefix**, written out.
- **Cost is never typed.** It comes from approved time at the rate copied when the hours were booked.
- **Cost and margin stay hidden from `psa_project_member`.** A new money field goes into `MONEY_FIELDS`
  (`src/security/permission-sets.ts`) in the same change.
- A `*.hook.ts` sits beside the object it runs on; its body has no module scope, so it declares its own helpers.

## How HotPSA is developed

AI sessions develop this app card by card. A person decides what is built and what it looks like, and is asked for nothing else. The way of
working is that of [Helpdesk](https://github.com/objectstack-ai/helpdesk/blob/main/AGENTS.md), itself the short form of HotERP's. What is built, in
which order and what "done" means is [`docs/ROADMAP.md`](docs/ROADMAP.md).

**The product owner** is Jack, GitHub accounts `os-zhuang` and `hotlong`. Approval is a review that approves, or the merge, by one of them; or the owner's
own words, quoted on the card or the pull request with their date. ⛔ A session's word that they agreed does not count.

1. **Design.** A phase, or a larger part of one, has a design in `docs/phases/<nn>/`: objects, states, a table of what each position may see and do,
   the screens as pictures, worked examples with their expected numbers, and what is left out. A session that did not write it reads it critically
   first. Where it computes cost, revenue, margin or an amount to bill, another session works out its examples from the questions alone, and a
   difference is settled before any code. The product owner agrees to it. ⛔ Until then its cards stay out of the queue and nobody writes their code.
2. **Cards.** The agreed design is cut into issues that one session finishes in one PR. A card says who it helps, what is wanted and *Done when*,
   which can be checked. It names the shared files it changes, so that two such cards do not run at once. A card that is ready gets `pm:queue`.
3. **Build.** The seat takes the next card, claims it and gives it a session of its own, which opens a draft PR and brings its checks to green.
4. **Review** by another fresh session, which reads the diff before the author's conclusion, lists every assertion the PR removed or loosened, puts
   mistakes into the code on purpose and looks whether a test notices. A later commit is read again.
5. **Merge.** When the review has passed on the last commit and the checks are green, the seat marks the PR ready and lets it merge, squashed.
6. **Findings go back to the queue** as cards. ⛔ A fault that lets somebody see or do what they may not is reported through *Security* → *Report a
   vulnerability*, never in a public issue or PR.
7. **Acceptance** of a phase, by a session that built nothing in it: from a clean checkout, on PostgreSQL, as each position, on a computer and a phone.
   `docs/phases/<nn>/acceptance.md` says what was tried and what was not verified. A release follows when it lists nothing as failed.

**What goes to the product owner:** designs; a change of scope, price or licence; deleting or renaming something that is released; what is published;
code from outside; and every PR that changes `AGENTS.md`, `CLAUDE.md`, `LICENSE*`, `CLA.md`, `.github/**` or `.claude/**`. A question comes with the possible
answers, one of them recommended. ⛔ Nothing else waits for them.

**A second reading, by another fresh session,** is needed for a PR that changes who can see or do what, how hours, cost, revenue or margin are
computed, deletes or renames an existing object or field, or crosses a platform major version.

**When to stop.** A card that needs a decision gets `needs-user-decision` with its question, and the seat goes on with the next one. So does a card
whose PR fails its review twice for the same reason. When `main` is red, nothing else is merged before its repair.

Seats, claims, card states and labels follow objectstack `.claude/skills/pm-dispatch`. ⛔ Not restated here. Where the two differ on review or on
what the owner is asked, this file holds for this repository.

### Rules for the work

- **A platform defect or gap is never worked around.** File it at objectstack with the smallest metadata that shows it, mark the card here `pm:blocked`
  with a `Blocked-by:` line, and mark the waiting place in the code `PLATFORM-GAP objectstack-ai/objectstack#<number>`.
- **Runs on the community edition.** Enterprise features may add to it, ⛔ never be required by it.
- **The answers come before the code.** Expected numbers come from the card or the design, ⛔ never from the program's own output.
- ⛔ Never skip, disable or loosen a test to get green.
- Anything two people can do at once is tested that way against the running app on PostgreSQL, with [`test/kit`](test/kit/README.md): `bootStack` runs
  in-process SQLite, which serialises writers and hides the failure. A change to a screen is walked through in a browser as the position that does the
  work, and not as the administrator.
- **Every PR adds a changeset** (`pnpm changeset`), written for the customer's administrator, or an empty one (`--empty`) when nothing ships to users. The
  release PR that `pnpm changeset:version` makes adds an empty one too.
- **The required checks of `main`** are *Verify*, *On PostgreSQL*, *In a browser* and *Changeset*. ⛔ A job is not renamed without changing the rule of
  the branch with it.
- ⛔ Nothing is copied or translated from another PSA product: no code, text, test data or list of tables and fields. What it does for its users may be
  studied in its public documentation. No other product's name or logo appears in the app.
- HotPSA is AGPL-3.0-only ([`LICENSE`](LICENSE)), without additional permissions, like HotERP, and ObjectStack AI LLC may also offer it commercially
  (product owner, 2027-01-01). So ⛔ no code, text or picture from outside is merged before its author has signed [`CLA.md`](CLA.md). Outside is whoever is not employed
  by ObjectStack AI LLC and has no contract that gives it the rights.
- **Release:** `pnpm changeset:version` in a PR of its own; its merge makes the tag and the GitHub release. *Publish to marketplace* is then started by hand for
  that tag: staging, where a session that did not build it installs and tries it, then production, on the product owner's word for that version.
  Without a tag the same workflow puts `main` on staging as a preview.
  `objectstack.manifest.json` and `listing/` are what customers read before they install: they name only what the version does.
- ⛔ No secret, real address or real customer's data in this repository, its issues or its pull requests: all of them are public.
- Speak Chinese with the product owner. Code, commits, issues, pull requests and comments are in English.

## Verify your work (do this after every metadata change)

Metadata mistakes fail **silently at runtime**, not at edit time — a bare field
reference in a predicate (`done` instead of `record.done`) is an unknown
variable, so the predicate cannot be evaluated on any record: an action whose
`visible` reads it is hidden on every record, and an `error` validation rule
that reads it refuses every write; a dangling widget binding renders an empty chart. Catch
them before you ship:

```bash
pnpm run validate      # schema + CEL predicates + widget bindings (no artifact)
pnpm run typecheck     # TypeScript types against @objectstack/spec
```

`pnpm run validate` runs the **same gates as `pnpm run build`** (Zod protocol
schema, CEL/predicate validation with `record.<field>` existence checks, and
dashboard widget-binding integrity) but emits no `dist/` — so it is the fast
inner-loop check after editing an `*.object.ts` / `*.view.ts` / `*.action.ts` /
`*.flow.ts`. Both exit non-zero with a located, corrective message on failure.
Run `pnpm run build` when you need the compiled `dist/objectstack.json` artifact.

**Never report a metadata change as done until `pnpm run validate` passes.**

## Naming Conventions

| Context | Convention | Example |
|:--------|:-----------|:--------|
| Config keys (TS props) | `camelCase` | `maxLength`, `defaultValue` |
| Machine names (data values) | `snake_case` | `project_task`, `first_name` |
| Metadata type names | singular | `'agent'`, `'view'`, `'flow'` |
| File names | `{name}.{type}.ts` | `task.object.ts`, `main.app.ts` |

## Key Rules

1. **Zod First** — All schema definitions start with Zod. Types are derived via `z.infer<>`.
2. `defineStack()` is the single configuration entry point in `objectstack.config.ts`.
3. Metadata reaches the stack through barrels: each `src/*/index.ts` exports what its
   directory holds, and `objectstack.config.ts` already hands every barrel to
   `defineStack()` through `exportsOf()` — a typed `Object.values()` that still
   type-checks while a barrel is empty, so keep it. Export a new file from its barrel
   rather than adding a key for it.
4. Import from `@objectstack/spec` — never use relative paths into the spec package.
5. **Predicates are CEL** — `visible`, `disabled`, `requiredWhen`, validation rules,
   flow conditions and sharing rules reference record fields as `record.<field>`,
   never bare `<field>`. A bare reference is a silent runtime bug (`pnpm run validate`
   now rejects it).

## Project Structure

```
hotpsa/
├── objectstack.config.ts    # defineStack() — the single entry point
├── src/
│   ├── objects/              # Business object definitions (snake_case names)
│   ├── hooks/                # The list of every hook (files sit in objects/)
│   ├── positions/            # Positions an administrator assigns to people
│   ├── sharing/              # Sharing rules
│   ├── views/                # UI view definitions (list, form, kanban, calendar)
│   ├── actions/              # Custom actions (buttons, bulk ops)
│   ├── flows/                # Automation flows & workflows
│   ├── dashboards/           # BI dashboards
│   ├── apps/                 # App navigation & page structure
│   ├── skills/               # AI skills
│   ├── picklists/            # Shared option sets that select fields reuse
│   ├── security/             # Permission sets (what signed-in users may do)
│   ├── datasets/             # Analytics datasets that dashboard widgets bind to
│   ├── forms/                # Data-entry forms, each creating a record of one object
│   ├── data/                 # Sample rows (seeds), loaded on each boot
│   ├── knowledge/            # Knowledge sources AI clients search by meaning
│   └── translations/         # One file per language; the config's `i18n` block lists the languages
```

These are exactly the directories `objectstack.config.ts` wires: it imports each
one's `index.ts` and hands every export to its stack key. Generators write labels in the
source language only; `pnpm run i18n:check` lists what each language still
lacks. A new directory
under `src/` is never loaded, and `pnpm run validate` neither counts nor checks
what it holds, until its `index.ts` barrel is imported in `objectstack.config.ts`
and handed to its stack key there.

## Change the app in `src/` — a Studio change stays in its database

`src/` is what ships: `pnpm run build` and the `Dockerfile` compile it, and
nothing else, into `dist/objectstack.json`. Studio, in the Console that
`pnpm run dev` serves, never writes `src/`. A change saved there to an item
this app ships (a view, a dashboard, a report) is an item of the package
`<this app's package id>.custom`, stored in that environment's database —
locally, `.objectstack/data/`. It is not in the build and does not reach a
deployment.

- **Make every change to the app in `src/`**, never through Studio or the
  metadata API of a running server: `src/` is what is validated, reviewed and
  deployed. When a person tried something in Studio and wants it in the app,
  make the same change in `src/`.
- **A customization that should stay one moves as a package.** With the dev
  server running, `npx os login --url http://localhost:3000` once, then
  `npx os package export --url http://localhost:3000`, writes every package the database
  holds that `src/` does not register, the `.custom` package among them, to
  `objectstack-export/NN-ID/objectstack.json`. Commit that directory. After
  the deployment is up, install each file into it, in the numbered order:
  `npx os package install objectstack-export/NN-ID/objectstack.json --url URL`.

`pnpm run build` prints a notice when the local dev database holds such a
customization.

## AI Skills

This project uses the ObjectStack skills catalog from the `@objectstack/skills`
dev dependency, which is released together with `@objectstack/spec` — so the
skills teach the version this project runs. They were installed for one agent
runtime, live in `.claude/skills/`, and are committed with the project. After
upgrading the `@objectstack/*` packages (`@objectstack/skills` moves with
them), re-install them from `node_modules` with the
[skills CLI](https://skills.sh/), naming your runtime:

```bash
npx skills@1.7.2 experimental_sync --agent claude-code --copy -y
```

Adding a second runtime? Re-run it with that runtime's `--agent` name.
⛔ Keep `--copy`: without it the skills are symlinks into `node_modules`, which
is not committed, so a fresh clone of the project has none.
⛔ Do not use `--agent '*'`: it copies the catalog into dozens of agent
directories at once, and all of them then land in your next commit.

## How this project runs

Read the **objectstack-project** skill (`.claude/skills/objectstack-project/SKILL.md`,
or the same path under the runtime you synced to) before you decide where a
change belongs or what to write first, write a test, open a PR, cut a release or
bump `@objectstack/*`. It says
whether a change belongs in this app or in the platform, what the app tests and
what `validate`, `lint` and `verify` already check, and how a change reaches
customers. Its last section names the skill for each kind of metadata.

## Learn More

- [ObjectStack Documentation](https://objectstack.ai/docs)
- [GitHub: objectstack-ai/objectstack](https://github.com/objectstack-ai/objectstack)
- [Skills CLI](https://skills.sh/) — Manage AI skills across agents

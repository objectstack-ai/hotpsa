# HotPSA

**The open-source PSA that shows what every project earns.**

For small and mid-size IT services and consulting firms. HotPSA builds the cost of each client project from approved hours. Run it on your own
servers, and change it to fit how you work.

**[hotpsa.com](https://hotpsa.com)** · [Documentation](https://hotpsa.com/docs) · [Try it](#try-it) · [Install it](https://hotpsa.com/docs/install) · [Roadmap](docs/ROADMAP.md)

[![The list Project Margins of a demo company: eight projects with their manager, labor cost, gross margin and margin in percent](apps/site/public/images/project-margins.png)](https://hotpsa.com)

> **Preview.** HotPSA has no released version yet. Try it, and do not run your business on it. The margin is the contract value less the cost so far, so it reads too
> high until a project ends.

## What it does

- **Margin of each project**: what it has cost so far and what is left of its contract value. Only approved hours count, and behind each total stand the person, the day and who approved it.
- **Hours by the week**: people book by project, job and day, and the project manager approves the week. Nobody approves their own.
- **Jobs and rate cards**: what you sell on a project, each job at its own price and with its own budget of hours.
- **Cost stays with the people you choose**: team members see no prices, cost or margin, and a project manager only what an accountant opens to them. An AI assistant sees what the person who connected it sees.
- **Expenses and closed months**: expenses are approved like hours. Once a month is reported, close it, and nobody adds or changes its hours and expenses any more.
- **Yours to change**: add a field on a page, without touching the source code. It is still there after an upgrade.

HotPSA works on its own, with no CRM needed, and there is no fee for each user. [The whole list](docs/what-it-does.md) says it in full, with what each position may
see and do. The [manual](docs/manual) has a page for each of them.

## Not here yet

Billing, accounting sync, resource scheduling, spreadsheet import of running projects, and a forecast of what a project will have earned at its end.
The [roadmap](docs/ROADMAP.md) says what comes when.

## Try it

You need Git, [Node.js](https://nodejs.org) 24 and [pnpm](https://pnpm.io/installation) 10.

```bash
git clone https://github.com/objectstack-ai/hotpsa.git
cd hotpsa
pnpm install
pnpm dev
```

Open `http://localhost:3000/_console/` and sign in as `admin@objectos.ai` / `admin123`. This account is a Project Accountant, so it sees prices, cost and margin.

The first start takes about half a minute. It loads a made-up company at work: eight people, eight projects and eight weeks of hours, some of them waiting for approval. It prints four
people to sign in as, with the same password, so that you can see what each position sees. ⚠️ These five accounts exist only under `pnpm dev`, because their password is public. An installation has none of them.

What you change is still there at the next start, except the staffing of a project manager, whose job and
share are set again.

## Run your own

HotPSA runs in Docker and keeps its data in your own PostgreSQL: [Install](https://hotpsa.com/docs/install), then [back it up](https://hotpsa.com/docs/run/backup) and
[update it](https://hotpsa.com/docs/run/update). An installation brings a few sample customers, rate cards and projects, without people.

## Contribute

Questions and faults go to [GitHub Issues](https://github.com/objectstack-ai/hotpsa/issues), and a security fault through *Security* → *Report a vulnerability*, never in public. Before a contribution from outside is
merged, its author signs the [contributor agreement](CLA.md).

HotPSA is built on [ObjectStack](https://objectstack.ai). The rules for people and agents who change it are in [AGENTS.md](AGENTS.md), and the design in
[`docs/product-design.md`](docs/product-design.md).

```bash
pnpm verify          # validate, lint, translations, types, build, tests, record access
pnpm test:postgres   # the built app on PostgreSQL, and several people at once
pnpm test:browser    # walks through screens as each position, on the built app and PostgreSQL
pnpm changeset       # say what changes for the administrator, or --empty when nothing does
```

The last two tests need a PostgreSQL server: [`test/kit/README.md`](test/kit/README.md) has one command that starts one. `psa.test.ts` holds the
business rules, run on the real engine. The website is in [`apps/site/`](apps/site/README.md).

The sample projects are left out by a server with `NODE_ENV=development`.

## License

HotPSA is licensed under [AGPL-3.0 only](LICENSE). Copyright (C) 2027 ObjectStack AI LLC. The text of the licence decides. For other terms there is a
commercial licence: [sales@objectstack.ai](mailto:sales@objectstack.ai).

Parts of it, such as the project, staffing and time model, were adapted from [HotCRM](https://github.com/objectstack-ai/hotcrm), which is under Apache-2.0. So are the skills in `.claude/skills/`, which come from
[ObjectStack](https://github.com/objectstack-ai/objectstack); [their licence](.claude/skills/LICENSE) is the text of both.

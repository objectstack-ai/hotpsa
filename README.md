# HotPSA

Run client projects in one place: who works on them, the hours they book, and the margin that results.
HotPSA is made for small and mid-size IT services and consulting firms. It is professional services automation
(PSA) built on [ObjectStack](https://objectstack.ai), and it runs on its own, with no CRM needed. After you sign in, the
app is called *Projects & Time*.

> Early version (0.1.0).

## What it does today

- **Customers and contacts**: a short list of who the work is for.
- **Projects**: presales, delivery or internal, from Unconfirmed to Closed, with the contract value, a billing cap, and what was agreed when the project was confirmed.
- **Project margins**: labor cost and gross margin of each project, in a list of their own, for those who may see them. While submitted or approved hours have no cost, it says *Cost Incomplete* and shows neither.
- **Jobs**: in what capacity people work on a project, such as architect or consultant, each with its bill rate, its budget of hours, and whether the customer pays for it. A job shows its
  hours by the state of their timesheet: approved, submitted and not submitted. Who sees prices also sees the first two as amounts.
- **Hours left**: the project manager enters what a job still needs, and booked hours come out of it by themselves. A job says when its estimate is used up, out of date or missing, and *Estimates to
  Update* lists those. Who sees the margin of a project also sees what the hours left will cost.
- **Staffing**: who works on which job of a project, and in what responsibility. The project manager is chosen on the
  project, which puts them on the staffing; a project cannot be Active without one.
- **People**: who works here, their hours a week, and *Sees Cost*, which only a project accountant ticks. With it a project manager sees the cost and
  the margin of the projects they manage, and a project director those of every project.
- **Cost of people**: what an hour of somebody costs, from a day on. Of the positions, a project accountant alone sees it. Hours take the cost of their day, and without one the usual cost of the job.
- **Rate cards**: the jobs that you sell, with the usual price and the usual cost of an hour. A job on a project starts with them. Hours keep the price and the cost they were booked at.
- **Time**: book hours by project, job and day; the week's timesheet is created for you. The project manager approves it in
  the Inbox, and only approved time counts toward the project. Nobody approves their own. An approved timesheet can be sent back to its person, with a reason.
  Who manages the project today reads what is submitted and approved on it, also from before their time, and who managed it before no longer does.
  A person has at most 24 hours on a day, over all projects, and none after the Sunday of this week.
- **Expenses**: what somebody paid for a project, with *Rebilled* when the customer pays it back. The project manager approves each one, and nobody their own. Who manages
  the project reads what is submitted and approved on it, and can send an approved one back. Expenses do not count in a project's cost or margin yet.
- **Closed time**: a project accountant closes time through a day. Up to it nobody adds, changes, moves or deletes hours or expenses, and neither a timesheet with hours there nor an expense is sent back. What waits can still be approved.
- **Reminder**: on Monday at 9 in the company's time zone, whoever has not submitted the hours of last week gets a message, once. It names the days that
  are still open where a part of the week is closed, and a week that is closed as a whole is not asked for. *Not Submitted*
  shows them to their project manager. Who did not work that week says so with *Nothing to Book*.

| Position | Can |
| --- | --- |
| Project Accountant | read every project, timesheet and expense with cost and margin, keep the people, what they cost and the rate cards, close time, decide who sees cost |
| Project Director | read and edit every project, approve the project managers' own time and expenses, keep the people and the prices on the rate cards; cost and margin only with *Sees Cost* |
| Project Manager | open projects, add their jobs and staff them, approve their team's time and expenses, see prices; cost and margin only of the projects they manage, and only with *Sees Cost* |
| Project Team Member | read the projects they are staffed on and enter their own time and expenses, without prices, cost or margin |

## Not here yet

Taking the cost of booked hours again after a cost was corrected, a forecast of the whole project, tasks and project plans, expenses in the margin, a to-bill list, dashboards, languages other than English, and a
connection to HotCRM. Gross margin is the contract value less the cost so far, so it reads too high until a project ends. When a user is renamed, their staffing rows and their weeks show the old name until each is saved again.

## Run it

```bash
pnpm install
pnpm dev
```

Open `http://localhost:3000/_console/` and sign in as `admin@objectos.ai` / `admin123`, the development administrator. That account holds the position
Project Accountant, so it sees prices, cost and margin. The first start loads a company at work, which takes about half a minute: eight made-up people, eight projects
and eight weeks of hours, some of them waiting for approval. It prints four people to sign in as. All have the password of the administrator, and exist
only under `pnpm dev`. What you change stays at the next start, except the staffing of a project manager, whose job and share are set
again. An installed HotPSA brings sample customers, rate cards and projects with their jobs, without people. A server with
`NODE_ENV=development` leaves the projects out.

## Check a change

```bash
pnpm verify          # validate, lint, translations, types, build, tests, record access
pnpm test:postgres   # the built app on PostgreSQL, and several people at once
pnpm test:browser    # walks through screens as each position, on the built app and PostgreSQL
pnpm changeset       # say what changes for the administrator, or --empty when nothing does
```

The last two tests need a PostgreSQL server: [`test/kit/README.md`](test/kit/README.md) has one command that starts one. `psa.test.ts` holds the
business rules, run on the real engine. Contributor and agent rules are in [AGENTS.md](./AGENTS.md). The manual is in [`docs/manual/`](docs/manual), and the website that shows it in [`apps/site/`](apps/site/README.md).

## Origin

The project, staffing and time model comes from the Project Delivery module of
[HotCRM](https://github.com/objectstack-ai/hotcrm).

## License

HotPSA is licensed under [AGPL-3.0 only](LICENSE). Copyright (C) 2027 ObjectStack AI LLC. The text of the licence decides. For other terms there is a
commercial licence: [sales@objectstack.ai](mailto:sales@objectstack.ai).

Parts of it were adapted from HotCRM, which is under Apache-2.0. So are the skills in `.claude/skills/`, which come from
[ObjectStack](https://github.com/objectstack-ai/objectstack); [their licence](.claude/skills/LICENSE) is the text of both.

Before a contribution from outside is merged, its author signs the [contributor agreement](CLA.md).

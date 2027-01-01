# Roadmap

For small and mid-size IT services and consulting firms that run client projects on spreadsheets today.

> **Only phase 1 is built. The phases after it are a proposal**: the product owner has not agreed to their content or order, and the product design behind them is a draft. Until they have agreed to a
> phase's design, nobody writes its code ([`AGENTS.md`](../AGENTS.md), *How HotPSA is developed*).

| Phase | Content | Done when |
|---|---|---|
| 0 Foundation | the checks that let AI sessions merge safely: tests on PostgreSQL and in a browser, changesets, the rule of `main`, registration with the fleet | a broken permission, number or screen turns a required check red |
| 1 Projects and time | customers, contacts, projects, staffing, rate cards, time entries, timesheet approval, cost and margin from approved time | a team books a week, the manager approves it, and the project shows the right cost and margin |
| 2 Margin you can trust (0.2) | margin to date beside the margin forecast at completion; cost per person and price per role on a project; budgets, project expenses, a weekly timesheet grid | the forecast of an agreed worked example comes out right while the project runs, and five rows of a week are filled in within a minute |
| 3 Staffing (0.3) | bookings across projects, open roles, tentative projects, leave, utilization | a lead sees who is free and who is overbooked, and a changed booking moves the margin forecast |
| 4 Billing (0.4) | what can be billed from time, expenses, milestones and retainers; invoices, and a connection to one accounting software | a push that is cut off and tried again makes no second invoice, and voided work can be billed again |
| 5 Ready to publish (1.0) | an overview for the lead, a revenue forecast, AI that drafts and a person who confirms, import tools, more languages, the complete manual | pilot customers run one whole month-end on it |

**Known limit of phase 1:** gross margin is the whole planned revenue less the cost so far, so it reads too high while a project is still running. And
one rate card holds both cost and price, so people of one grade share one cost. Phase 2 is to settle both, before anybody keeps real data here.

Phase 0 has its four checks. Still open there: the rule of `main` and the registration with the fleet.

Phase 1 was built before this way of working was in place. It has business tests, and has had no independent review or acceptance yet: both are owed.

**Out of scope:** general ledger, tax invoices, payroll.

# Roadmap

For small and mid-size IT services and consulting firms that run client projects on spreadsheets today.

> **Only phase 1 is built.** The product owner agreed to the [product design](product-design.md), and with it to the order below, on 2027-01-01. Each phase still gets a design of its own, and nobody writes its code before the product owner
> has agreed to that one ([`AGENTS.md`](../AGENTS.md), *How HotPSA is developed*).

| Phase | Content | Done when |
|---|---|---|
| 0 Foundation | the checks that let AI sessions merge safely: tests on PostgreSQL and in a browser, changesets, the rule of `main`, registration with the fleet | a broken permission, number or screen turns a required check red |
| 1 Projects and time | customers, contacts, projects, staffing, rate cards, time entries, timesheet approval, cost and margin from approved time | a team books a week, the manager approves it, and the project shows the right cost and margin |
| 2 Margin you can trust (0.2) | cost for each person and a price for each job on a project; a weekly timesheet; budgets, hours left, expenses; what was earned, and the margin when the project is done. Its core is the first release, a beta; retainers, notices and import follow. [Design](phases/02/design.md), agreed on 2027-01-01 | every [example](phases/02/examples.md) comes out right; five rows of a week are filled in within a minute; one pilot customer runs real projects on it for a month and confirms the forecast |
| 3 To bill (0.3) | what can be billed from time, expenses, milestones and retainers; billing batches with a printable list, and their export; adjustments; prices that begin on a day | no work is in two valid batches, and the work of a voided batch can be billed again |
| 4 Staffing (0.4) | bookings across projects, open jobs, tentative bookings, leave, utilization | 100 people over 26 weeks scroll smoothly, and a changed booking moves the forecast |
| 5 Ready to publish (1.0) | an overview for the lead, a revenue forecast, AI that drafts and a person who confirms, languages beyond English and Simplified Chinese, the complete manual | pilot customers run one whole month-end on it |

**Known limit of phase 1:** gross margin is the whole planned revenue less the cost so far, so it reads too high while a project is still running. And
one rate card holds both cost and price, so people of one grade share one cost. Phase 2 is to settle both, before anybody keeps real data here.

Phase 0 is done: `main` requires the four checks since 2027-01-01, and the repository is registered with the fleet.

Phase 1 was built before this way of working was in place. It has business tests and an [acceptance](phases/01/acceptance.md), which found one fault in the numbers (#47). An independent review of its code is still owed.

The invoice itself, its number, tax and payment stay in the customer's accounting software. A connection to one comes once pilot customers have said which.

**Out of scope:** general ledger, tax invoices, payroll, tickets of IT operations.

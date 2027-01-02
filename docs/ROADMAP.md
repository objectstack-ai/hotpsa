# Roadmap

For small and mid-size IT services and consulting firms that run client projects on spreadsheets today.

> Phase 1 is built, and the first release is being built. The product owner agreed to the [product design](product-design.md), and with it to the order of the phases, on 2027-01-01. Each phase still gets a design of its own, and nobody writes its
> code before that one is agreed ([`AGENTS.md`](../AGENTS.md), *How HotPSA is developed*). Versions come in this order; there are no dates.

| Version | What a company can do then | Done when |
|---|---|---|
| 0.1 Projects and time. **Built**, not released | keep customers, projects and staffing; book hours and have them approved | a team books a week, the manager approves it, and the project shows the right cost |
| **0.2 Margin you can trust.** The first release, a beta. **Being built** | fill in a week on one screen; see what a project earned, what it cost and what will be left when it is done | every [example](phases/02/examples.md) that belongs to it comes out right; five rows of a week are filled in within a minute |
| 0.2, updates | start with projects that are already under way; monthly fees; notices | a pilot customer runs real projects for a month and confirms the forecast, also of a project that was half done on the first day |
| 0.3 To bill | see what is not billed yet, and hand it to the accounting software | nothing is billed twice or forgotten; what was billed wrongly can be billed again; hours of the last day of a month can be in that month's batch |
| 0.4 Staffing | see who is free and who is overbooked, and plan the coming weeks | 100 people over 26 weeks scroll smoothly, and a changed booking moves the forecast |
| 1.0 Ready for everybody | report from HotPSA at the end of a month, and let AI draft | pilot customers run one whole month-end on it, and its numbers do not move afterwards |

## Updates of 0.2, in this order

1. **Bring in what you have**: customers, people, rates and projects from spreadsheets, with the hours approved before you began. Without those the forecast of a project under way is wrong on the first day.
2. **Hours for somebody else**: a subcontractor without an account, or somebody who is ill at the end of a month.
3. **Notices** when the budget is nearly used or the margin falls below the target.
4. **Monthly fees** (retainers), with the hours included in them.
5. **Presales becomes delivery** in one step; **questions to AI** about five numbers that are defined once; for a fixed fee, the **value at bill rates** beside what was earned.

## Kept out on purpose

- **Hours are not refused when a budget is full.** People would book them elsewhere, and the cost would leave the project that caused it. HotPSA warns instead.
- **Billing does not approve hours**, and neither does AI. Each number rests on a person who said yes.
- **Hours that nobody entered are not assumed**, and nobody has to type zeros.
- **No steps of approval, approval by the customer, or health in red, yellow and green** before 1.0.
- General ledger, tax invoices, payroll and tickets of IT operations. The invoice, its number, tax and payment stay in the accounting software; a connection comes once pilot customers have said which.

## For those who build it

### Steps of the first release

[Design](phases/02/design.md). The cards carry the step in their title; a step begins when the one before is merged.

| Step | Brings |
|---|---|
| 1 | positions and who sees what; the right approver; names, colours and demo data |
| 2 | closing time; the reminder and *Not Submitted*; cost in records of its own |
| 3 | jobs with a price; expenses; limits for hours |
| 4 | cost of a person from a day on; My Week |
| 5 | hours left; corrections; putting a wrong rate right; the two dashboards |
| 6 | what was earned, and the forecast |
| 7 | the project page and *Project Margins* |
| 8 | completing and cancelling; where each position begins |
| 9 | the manual, complete demo data, the interface in Chinese |
| 10 | acceptance, then the release on the marketplace |

### Cards of the updates

Import #29. Hours for somebody else #69. Notices #28. Retainers #26. Presales #62, questions to AI #50, value at bill rates #70. Waiting for the platform, and done when it can: a change of manager moves the waiting hours to the new one, #63. The margin on a dashboard, #57, needs a way to keep it from people who do not see cost.

### What each later design has to settle first

| | To settle | To try first |
|---|---|---|
| 0.3 | the end of a month in the middle of a week; taking prices again, also for hours of 0.2; a change of the contract with a date; contracts by the day | a batch that is confirmed twice at the same moment |
| 0.4 | open jobs in the past; part-time from a day on; which internal work counts as useful | 100 people over 26 weeks; the hours of each week after a booking, a holiday or leave is changed |
| 1.0 | what stands still after a month-end; what the draft of a week is made from: bookings first, then last week | one whole round with the accounting software that pilot customers chose |

1.0 also brings the overview for the lead, a revenue forecast, languages beyond English and Simplified Chinese, and the complete manual.

### State of the foundation

`main` requires four checks since 2027-01-01, and the repository is registered with the fleet. Phase 1 was built before this way of working was in place. It has business tests and an [acceptance](phases/01/acceptance.md), which found one fault
in the numbers (#47). An independent review of its code is still owed.

**Known limit until 0.2:** gross margin is the whole planned revenue less the cost so far, so it reads too high while a project is running. And hours cost what the rate card of their job says, so people on one job share one cost.

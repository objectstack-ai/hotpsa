# Product design

What HotPSA is as a whole, up to 1.0. Jack, the product owner, agreed to it on 2027-01-01:
「同意，下面讨论后续的AI自动化分阶段迭代开发流程」.

**What counts when two texts differ:** the design of a phase in [`phases/`](phases/) for that phase, then this file, then
[`ROADMAP.md`](ROADMAP.md) for the order. This file is the English version of the design that Jack read in Chinese; what
[phase 2](phases/02/design.md) has worked out since is linked and not repeated. From now on it is changed here, by pull request. A change of scope goes to the product owner first. 

**Names:** the original speaks of *roles*. The platform keeps that word for permissions, so here it is a **job**. Names of objects that are not built yet are
settled by the design of their phase.

## Goal and scope

An IT services or consulting firm of 20 to 200 people can answer three questions at any time: who is free, does the project still earn money, and which work
is not billed yet.

| Who | Does most often | What HotPSA has to do |
|---|---|---|
| Consultant, engineer | fills in hours every week | one screen for a week, as little typing as possible |
| Project manager | staffs, approves hours, watches the budget | shows the forecast margin before the budget is overrun |
| Project director | balances people across all projects | shows on one page who is overbooked and who is free |
| Project accountant | bills on time | shows on one page what is to be billed, nothing missing and nothing twice |

**Not done:** general ledger, tax, payroll, tickets of IT operations, a complete CRM. Tasks go only as far as hours and budgets need them.

## The main flow

Every number comes from hours that were entered once and approved once. Project accountants and project managers do not keep sums of their own.

```mermaid
flowchart LR
  P[Project, jobs, budget] --> S[Staffing] --> T[Weekly hours] --> A[Approval]
  A --> M[Earned, cost, forecast margin]
  A --> B[To bill] --> X[Billing batch] --> C[Accounting software]
```

Margin and billing are two separate lines: a fixed fee can be billed before it is earned, and the other way round.

## Data

Cost belongs to a person, price to a job on a project.

| Object | Key fields | Phase |
|---|---|---|
| `psa_project` | contract value and dates, monthly fee, billing cap, hours included a month, state | 0.1, changed in 0.2 |
| job on a project | price, budget hours, billable, hours left and the day they were entered; prices that begin on a day (0.3) | 0.2 |
| `psa_rate_card` | job, usual price, usual cost (project accountant only) | 0.1, changed in 0.2 |
| person | user, usual job, hours a week (0.2); share that can be staffed, target for billable time, work calendar (0.4) | 0.2, 0.4 |
| cost of a person | person, cost of an hour, from which day | 0.2 |
| `psa_project_member` | person, job (0.2); a price of their own (0.3). Share and dates move to the bookings in 0.4 | 0.1, changed |
| booking, and its sum for each week | job, person or open, dates, hours a day, tentative or confirmed | 0.4 |
| time off | person, day, hours | 0.4 |
| `psa_timesheet`, `psa_time_entry` | job, copied price and cost; the line of the billing batch (0.3) | 0.1, changed |
| expense | project, amount, rebilled or not (0.2); receipt (0.3) | 0.2 |
| billing item | day it falls due, amount, milestone or month | 0.3 |
| billing batch and its lines | customer, state, the other system, its invoice number, when it was sent and with what result | 0.3 |
| change of a contract | project, day, amount, budget hours, reason | 0.3 |

All hours and rates are by the hour. How a contract by the day is billed is decided for 0.3.

### Three rules that are never broken

1. An entry copies price and cost when it is written: those valid on the day worked, not on the day of typing. A later change of a rate does not change the past. If a rate was entered wrongly, hours that are not submitted are put right by *Correct Rate* (0.2), and a project accountant takes the values of the others again in bulk:
   a cost (0.2) whether billed or not, but never for a day that is closed; a price (0.3) only for hours that are in no valid batch. Before, after, reason and person are kept.
2. Hours, an expense or a billing item are in at most one valid billing batch at a time.
3. What is in a valid batch is not changed. Either the batch is voided first, or a correction or an adjustment is entered.

## Weekly hours

- The consultant sees one table for the week. Behind it there is one timesheet for each project, and each goes to its own project manager.
- Rows come by themselves: in 0.2 from the jobs a person holds; from 0.4 also from confirmed bookings, whose planned hours are shown lightly and taken over with a click.
- The whole week is submitted at once. If one project is sent back, only that part is filled in again. Sending back needs a reason.
- Corrections, closing time and who approves: [phase 2](phases/02/design.md). From 0.3, hours in a valid batch cannot be sent back either, even on an open day: they are corrected, or the batch is voided first.
- On a phone one day is shown. Nothing is entered offline.

## Staffing (0.4)

The main page lists people with their load in the coming weeks, and can be turned to projects.

| Word | Rule |
|---|---|
| Confirmed | takes up capacity and appears in the person's week |
| Tentative | takes up none; the page says by how much a person would be over if all were confirmed |
| Open | no person yet, only the job that is needed. It counts in the forecast with the price and the usual cost of the job |
| Unconfirmed project | a switch decides whether such projects count in load and forecast; single ones can be picked, to compare what signing one would do |
| Leave and holidays | are taken off by themselves |
| Past weeks | show the hours worked, and keep the plan beside them |

- A cell says what it means: *13 hours free*, *full*, *4 hours over*. Colour only helps.
- Open jobs are summed up in one row for each month, which opens into the single jobs.
- The list to choose a person from can be filtered by job and free time, and shows each person's free hours in the chosen dates, those with time first. A booking shows its total hours and its hours a day, and a period that is overbooked is marked while it is being planned.
- **Billable utilization** = billable hours ÷ (capacity − leave). Looking back it uses approved hours, looking ahead bookings.
- **Hours that can be staffed** = (capacity − leave) × the share of the person. With 40 hours and 80 %, 32. The share does not change utilization.
- An open job in a week that is over counts nothing: nobody did that work.
- *Tentative* says that the person is not settled yet, not that the work is doubtful. The latter is an unconfirmed project.
- Hours a week get a day from which they hold, so that looking back does not change when somebody goes part-time.
- An internal project says whether its hours count as useful, and can be open to everybody, so that not each person has to be put on it.
- A week that is all leave sets *Nothing to book this week* by itself.
- Skills are not matched before 1.0.

## Budget and margin

The project page shows what was earned, what was billed, what it cost, and one forecast: the margin when the project is done, beside the margin of the budget. The rules and the examples are those of [phase 2](phases/02/design.md). Later phases
add:

- **Three amounts beside the margin (0.3):** to bill; being billed (the batch is locked or sent and has no invoice number yet); billed (it has one). Billed does not mean paid.
- **Concessions (0.3):** a concession lowers earned and forecast revenue at once, for every kind of contract. With a cap, the cap is applied first and the concession taken off after it. Writing off what is above the cap only clears it from *to
  bill* and lowers nothing, because the cap already did. Example: a cap of 60,000, 63,000 approved, 3,000 written off above the cap and a concession of 1,500: earned is 60,000 − 1,500 = **58,500**.
- **Hours over in a retainer (0.3):** 0.2 shows them and their cost. From 0.3 the project manager can charge them, which makes a billing item that counts as revenue.
- **Hours left from bookings (0.4):** the larger of the hours left that were entered and the confirmed bookings ahead counts, and the page says which. Only when the project manager chooses *Use bookings* do bookings alone count. So margins do not jump
  on the day when 0.4 is installed and nothing is booked yet. Where a person is booked, their own cost is used.

This is a view for running the business. Whether it meets the accounting rules of a customer's country is for their accountant to say.

## To bill, and billing batches (0.3)

1. A project accountant chooses a day. HotPSA lists everything that can be billed up to it and is not: approved billable hours, rebilled expenses, milestones and monthly fees that are due; one batch for each customer.
2. It marks what needs a look: not approved, a price of zero, above the cap. What is not approved cannot be billed.
3. A project accountant confirms the batch, and its work is locked.
4. The batch is exported, and the invoice is written in the accounting software. Each batch gives a list that can be printed, without a number and without tax.
5. A wrong batch is voided and its work can be billed again. One that was sent can only be voided after saying what happens to the invoice on the other side.

A batch is a draft, locked, exported, invoiced or void. All but void are valid. After an export as CSV, a project accountant enters the invoice number, and the batch becomes invoiced.

- **Who is right:** HotPSA for the batch and its work; the accounting software for number, tax, PDF and payment. Until the two are connected HotPSA does not know what was paid.
- **Concessions and write-offs** are billing adjustments: an amount and a reason, entered by a project accountant. They change neither hours nor cost. A concession of 1,500 entered as −10 hours would take 800 of cost away as well.
- **Hours of the last days of a month** can be in the batch of that month, also when the month ends in the middle of a week. The design of 0.3 decides how: a week that can be submitted through a day, or such days a week later.
- **Prices that begin on a day** are found by the day worked. Taking prices again also reaches the hours of 0.2, as long as they are in no valid batch.
- **A change of the contract** is a dated row with amount, budget hours and reason. The value agreed at the start stays (0.2, rule 33).
- **Contracts by the day:** the design of 0.3 decides between hours divided by the hours of a day in that company (8, 7.5 or 7), and days as a unit, where nine hours are one day. A fixed 8 would bill a day of 7.5 hours about 6 % short.
- Each project says whether rebilled expenses count toward its cap. They do not unless it says so.

## Overview (1.0)

A first version, with hours and projects, comes with 0.2: see [phase 2](phases/02/design.md). At 1.0 the first page of a project director is above all a list of things to do:

- projects whose forecast margin is below the target, only for those who see cost
- people who are overbooked or free in the next four weeks, and open jobs
- last week's hours that were not submitted, and hours that wait for approval
- amounts to bill, and the projects where they have waited longest
- revenue of the next three months, with and without unconfirmed projects, and without weighing them by a probability

**A month-end that stands still (1.0):** when a project accountant closes a month, *earned* of that month stays as it was. What changes later counts in the open month. Until then *earned* is always worked out afresh, and the manual says why a number of last month can change.

## Who may see and do what

What a person costs is close to what they are paid. Only a project accountant sees it. A project accountant also decides, person by person, who sees the cost and the margin of projects, because the cost of a person can be worked out from it. The table for 0.2 is in
[phase 2](phases/02/design.md). Later phases add:

| | Team Member | Project Manager | Project Director | Project Accountant |
|---|---|---|---|---|
| Staffing | sees their own | proposes tentative bookings | confirms all | sees |
| Billing | no | sees that of their projects | sees | confirms, exports, voids |

Nobody approves their own hours or expenses. A rule, a message or an export never gives away a cost that the reader may not see.

## AI

A customer can let AI change the system itself safely: an administrator reviews each change before it is published. In daily work AI prepares a draft and a person submits it.

| AI does | Result | Who confirms |
|---|---|---|
| drafts this week's hours from bookings and a description | a draft | the person |
| looks for somebody for an open job | candidates and their free time | project manager or project director |
| explains why a margin fell | points at single hours, bookings and expenses | nothing is changed |
| prepares a customer's billing batch | a draft and a list of problems | a project accountant |
| adds a field, a report or a step of approval | a change of the system's definition | an administrator reviews and publishes it |

1. AI has the rights of the person who uses it, and no more.
2. It reads unless it was given the right to write.
3. It writes in four steps: draft, check, confirmation by the person, save. The check saves nothing and says which rule would be broken.
4. Sums come from the system. AI quotes the numbers that the page shows and adds up none itself.
5. What the person may not see is treated as not there. It does not say *you may not see this cost*.
6. What AI wrote is kept in the same history as what people wrote, marked as drafted by AI and with who confirmed it.

## Connections

1. **CSV** in and out: customers, people, projects, billing batches.
2. **One accounting software,** QuickBooks Online or Xero, built after pilot customers have chosen. Neither has been tried yet.
3. **Jira:** brings work logs into the draft of a week. No tasks are synchronised.
4. **HotCRM:** a deal that was won makes an unconfirmed project. Optional.

### HotERP

HotERP manages goods, HotPSA the time of people. Each works alone; only a company that sells equipment and also installs it needs both. The margin of a service is worked out in HotPSA. They meet only at billing:

1. When a project accountant has confirmed a batch, a draft invoice is made in HotERP, one line for each project, without goods.
2. HotERP sends back its number and whether it is posted and paid. Number, tax and payment are HotERP's.
3. Both keep customers of their own, matched by a customer code. They share no table.
4. Later, purchases and subcontractors of a project come back from HotERP as cost.

**Not built now,** and not before customers can use HotERP in production. The batch gets a neutral form, so that HotERP or any accounting software can take it. Only companies that are connected will see what was paid. Before the connection is built these are settled: customer codes, and refusal when the currencies differ; the tax rate, or a mark that it is
missing; a right in HotERP that only makes drafts; a unique source number, so that a second try makes no second invoice; the states that come back: draft, posted, reversed, deleted, and part payments, credit notes and write-offs; only one way out, so no batch goes to two systems; the hours as
an attachment. None of it has been tried.

## Decided

Jack, 2027-01-01:

1. Who sees the cost and the margin of projects is granted by a project accountant, apart from anything else.
2. Each billing batch gives a list that can be printed, without a number and without tax.
3. No month-end closing and no revenue records before 1.0. Earned is always worked out afresh.
4. Hours may be booked before the contract is signed, and cost. They can be billed only once the project is confirmed. Presales hours are booked on a presales project.

## Assumed, and still open

- Which accounting software comes first: asked of pilot customers, and built after they have chosen.
- Expenses are those of projects. Nothing is paid back to employees.
- Only a project director confirms bookings. In a small firm one person can hold both positions.
- Each company uses one currency.

## To try before a phase begins

- **0.4:** the staffing page with 100 people and 26 weeks; whether the hours of each week come out right after a booking, a holiday or leave is changed.
- **Accounting:** one whole round with the chosen software: permission, an invoice, a second try after a time-out, and reading a payment.

**After 1.0:** customer portal, matching skills, comparing offers, AI that sorts approvals, several currencies, revenue by accounting rules, a phone app that works offline.

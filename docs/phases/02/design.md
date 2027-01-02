# Phase 2: margin you can trust (0.2)

> **Agreed** by the product owner, Jack, on 2027-01-01: 「同意」, to a summary in Chinese that listed the seven points of *Left open by the product design*. A change of scope goes back to him ([`AGENTS.md`](../../../AGENTS.md)).

After this phase a project shows what was earned, what it cost, and what will be left when it is done. People fill their week in on one screen. What a person costs is kept apart from
what a job is billed at, and only those whom a project accountant chooses see cost and margin.

The [product design](../../product-design.md) behind it was agreed by the product owner, Jack, on 2027-01-01 (see *What is agreed already*). This page says how phase 2 does it. The numbers the rules must produce are in
[`examples.md`](examples.md), and what was tried on the platform is in [`trials.md`](trials.md).

Nothing of 0.1 was released, so there is no customer data to carry over.

## What is agreed already

Jack agreed to the product design on 2027-01-01: 「同意，下面讨论后续的AI自动化分阶段迭代开发流程」. With it, four decisions that bind this phase and the next ones:

1. Who sees cost and margin is granted by a project accountant, apart from anything else.
2. Each billing batch gives a list that can be printed, without a number and without tax (0.3).
3. No month-end closing and no revenue records before 1.0.
4. Hours may be booked before the contract is signed, and cost. They can be billed only once the project is confirmed.

## The first release

HotPSA is released for the first time with the core of this phase, as 0.2 and marked as a beta. Jack chose so on 2027-01-01, on a decision card: 「0.2 核心版,标 Beta」. These parts follow in later releases, and the manual says so:

| Follows later | Rules and examples |
|---|---|
| Retainers. Until then *Retainer* cannot be chosen as a billing type, because it would show a wrong margin | rules 18 and 19 for retainers, 27, and what 16 says about them; `psa_project_month`, `psa_month_cost`; examples 3, 4, 15, 23 |
| Notices about the budget and the target margin. The marks are there | rules 28, 29; example 20 |
| Import from spreadsheets, with the hours approved before the start | *Screens*, Import |
| Ordinary hours entered for somebody else, such as a subcontractor without an account, or hours forgotten by somebody who has left | as rule 10 does it for corrections |
| A presales project becomes a delivery project in one step; questions to AI about five numbers; the value at bill rates on a fixed fee | each gets a design first |

What is built after the release finds customers' data in place: a field that is renamed, removed or given another meaning needs the steps to carry it over.

## Words

| Word | Meaning |
|---|---|
| job | the capacity in which somebody works on a project: architect, consultant. It carries the price. The platform keeps the word *role* for permissions and refuses it as a name |
| approved, submitted | the state of the timesheet that an hour stands on. Draft and sent-back hours count nowhere; they are shown as *not submitted* |
| done | approved and submitted hours, billable or not |
| hours left | what the project manager expects still to be needed for a job |
| earned | what the work approved so far is worth under the contract. It is not what was billed or paid |
| over | the project is Completed or Closed |
| sees cost | a mark that a project accountant sets on a person. It opens the cost and the margin of the projects that this person manages, or of all projects for a project director |
| rebilled expense | an expense that the customer pays back at cost |

## Objects

| Object | What it holds |
|---|---|
| `psa_person`, new | user (one row for each), usual job, hours a week (40 unless changed), active, *sees cost* (project accountant only) |
| `psa_person_cost`, new | person, cost of an hour, valid from. One row for each person and day. It holds until the next one begins |
| `psa_rate_card`, changed | one job: name, usual bill rate an hour, usual cost of an hour, active. Seniority, unit, *internal*, the two dates and the rule *not below cost* go |
| `psa_project_job`, new, under a project | job (a rate card), name, bill rate (copied from the card, can be changed), billable, budget hours and those agreed at the start (rule 33), expected total hours and the day and the done hours when that was entered. Worked out: approved and submitted hours and amount; hours and amount left |
| `psa_project_cost`, new, one for each project | everything of a project that tells its cost: cost so far, cost left, cost when it is done, margin so far, forecast margin, budget margin, target margin, *Cost incomplete*. And who may read it |
| `psa_job_cost`, new, under `psa_project_cost`, one for each job | cost of an hour for the budget (copied once, project accountant only), approved and submitted cost, cost left, budget cost |
| `psa_project_member`, changed | one row for each person **and job** on a project. The rate card and *billable* move to the job. Share and dates stay until staffing (0.4) |
| `psa_time_entry`, changed | the job on the project; the state of its timesheet (a copy); where its cost comes from: *person*, *usual cost* or *none*; the entry it corrects |
| `psa_timesheet`, changed | an approved one can be sent back (rule 9). It is *ordinary* or *correction*, and says who entered it; one for each person, project, week, kind and who entered it (rule 10). It always runs from Monday to Sunday, and nobody changes its days. A week in which a month ends is settled for 0.3 |
| `psa_project`, changed | contract value and the one agreed at the start (rule 33), billing cap, monthly fee, hours included a month, contract start and end, expense budget to rebill and our own, final amount when cancelled. *Gross margin* of 0.1 goes. *Draft* is called *Unconfirmed* |
| `psa_project_month`, new, under a retainer | month, hours, hours included, hours over |
| `psa_month_cost`, new, under `psa_project_cost`, one for each month of a retainer | cost of the hours over |
| `psa_expense`, new | project, person, date, what for, amount, rebilled or not, state, approver |
| `psa_rate_change`, new | each Correct Rate: job, price before and after, from which day, why, by whom, how many entries and hours took the new price |
| `psa_cost_change`, new | each time a project accountant recalculates cost: whose hours, from when, why, by whom, how many entries got another cost, and what those cost before and after |
| `psa_person_week`, new | person, week, whether everything was submitted, *nothing to book* and who set it. The list *Not Submitted* reads it |
| `psa_week_row`, new, under `psa_person_week` | job on the project, the seven days as typed, total, state and reason of the timesheet. A copy for typing (*Screens*, My Week) |
| `psa_settings`, new, one row | *time is closed through* (a day), *an estimate is old after* (14 days) |

Everything is in the company's one currency.

## Who may see and do what

Project Accountant is a new position. Cost is opened person by person: a project accountant ticks **sees cost** on a person.

| | Team Member | Project Manager | Project Director | Project Accountant |
|---|---|---|---|---|
| Projects | reads those they are on | reads and edits those they manage, reads those they are on | reads and edits all | reads all |
| Own hours and expenses | yes | yes | yes | yes |
| Approve hours and expenses | no | of the projects they manage, never their own or what they changed or submitted for somebody else | all, with the same exceptions | no |
| Put right and submit the open hours and expenses of somebody inactive (rule 8) | no | on the projects they manage | all | no |
| Bill rates, contract value, earned, revenue when it is done, total of the expenses of a project | no | of the projects they reach | all | all |
| A single expense of somebody else | no | of the projects they manage | all | all |
| Run Correct Rate | no | on the projects they manage | all | no |
| `psa_rate_change`; written by Correct Rate alone | no | reads those of the projects they reach | reads all | reads all |
| Estimate the hours left | no | of the projects they manage | all | reads |
| Cost and margin of a project and of its jobs | no | **with *sees cost***, of the projects they manage | **with *sees cost***, all | all |
| Cost of a person; cost on an entry or a timesheet; usual cost of a job; cost of an hour for the budget; `psa_cost_change` | no | no | no | reads and writes |
| *Nothing to book this week* | their own | people of the projects they manage | all | reads |
| Rows of My Week | their own | their own | their own | their own |
| People | name and job | name and job | keeps them | keeps them |
| Set *sees cost*; close time through a day | no | no | no | yes |

- **An administrator follows the same rule**: without a position they see no price, cost or margin, and with Project Accountant all three. This keeps money out of sight by default. It is not a barrier, because an administrator can give any position, also to
  themselves; that is also the way back when the only project accountant leaves. Where money is closed to an administrator, the page says so and names the step.
- Cost and margin stand in records of their own (`psa_project_cost`, `psa_job_cost`, `psa_month_cost`), not in fields of the project. They are shared with the project's manager and the project directors, each only with *sees cost*, and with the project accountants.
  Who becomes or stops being manager or project director, gets or loses the mark, or becomes inactive, gets or loses them at once; the lists of readers are also worked out again every night. When somebody stops being a project director and
  the platform cannot tell the app at once, reading asks for the position as well as the list. The user of a person cannot be changed once it is set, and only a project accountant sets or clears the mark, also when a person is created or imported.
  Somebody who is only on the team of a project never sees its cost, also with the mark.
- Beside *sees cost* stands: *Whoever sees the cost of a project can work out what a person costs, at once where one person alone does a job.*
- Every permission set closes every other money field by name: a set that says nothing about a field leaves it open. A test reads each object as each position and compares the fields that come
  back with this table.
- A view, a notice, a message of refusal, an export and the history of a record give nobody a field that they cannot see on the record.

## Rules

### Time

1. An entry names a job that its person holds on the project. With one job it is filled in, with several the person chooses. Without one the booking is refused.
2. **Cost** is the person's cost on the day worked. Without one it is the usual cost of the job, and the entry says *usual cost*. Without that either, the cost stays empty and the entry says
   *none*. It is never taken as zero.
3. **Price** is the job's bill rate, and cost is that of rule 2, when the entry is first saved. Both are taken again when its job, project or day changes. Nothing else changes them, but for Recalculate Cost and Correct Rate. Prices that begin on a day come with 0.3.
   **Correct Rate** is for a rate that was typed wrongly. On the job, the project's manager or a project director names the wrong price and the right one, with a reason, and sees how many hours of which days it will change before they say yes: on earlier days the old price may have been right. They can leave out the hours before a day. Ordinary hours of that job that are not submitted and carry the wrong price take the right one, also on a closed
   day; so does the job, if it still has the wrong one. It can be run again. Submitted hours are rejected first, which a closed day allows. Approved hours are sent back first; on a closed day a project accountant sets an earlier day for as long as that takes (rule 7). A correction (rule 10) follows the entry that it corrects, whatever its own state. What was done is kept in `psa_rate_change`. Editing the
   rate of the job, up or down, leaves all hours as they are.
4. Every entry keeps its price, also when it is not billable. Whether it counts as revenue follows from the project's billing type, the job's *billable* and the entry's *Not billable* as they are now. Changing one of the first two
   changes all hours so far, and the page says so before it is saved. On an entry *billable* can only be switched off.
5. The cost and the amount of an entry are rounded to the cent. So are amounts that are worked out from them, at the end. Shares, averages and months are not rounded on the way. Hours included are shown to two decimals, percentages to one.
6. Somebody may book on an Unconfirmed project. That counts as cost.
7. **Time is closed through** a day that a project accountant sets, yesterday at the latest. Up to it no hours or expenses are added, changed, moved or deleted, but for the price by Correct Rate (rule 3). What was entered before can still be submitted, approved or rejected, so a week is not stuck because a month
   ends in it. Before closing, a project accountant sees what is still draft or submitted up to that day. To change a rejected entry on a closed day, a project accountant sets an earlier day for as long as it takes; the page names the days that open again and asks once. The history shows each change.
8. Only the person themselves submits their hours and expenses (but for rule 10). For somebody who is inactive, the project's manager or a project director submits what is still draft or was sent back or rejected on that project, and gives a reason. Before that they may lower or delete these hours and expenses, mark hours *Not billable*, and put hours on another job that the person held on the same project. They add nothing, raise nothing, and change neither day nor project: nobody is there to confirm it. The history shows who did it and the value before. For this they can read what that person has open on the project. It ends when the person is active again. **The approver** is who manages the project when they are submitted. When the manager changes, what is waiting goes to the new one, and the old one loses access to it.
   A project director may decide any of them, and is the one asked when the person manages the project, or when its manager changed or submitted it for somebody inactive. What a project director submitted that way goes to the manager. Nobody approves what is their own, or what they entered, changed or submitted for somebody else. If nobody is left, an administrator for whom that holds is asked.
9. An approved timesheet or expense is **sent back** to draft by who may approve it, with a reason, while none of its days is closed. That is who manages the project today, or a project director, and by rule 8 nobody who entered, changed or submitted those hours for somebody else. So the
   manager reads every approved timesheet and expense of the project, also those from before their time, without cost; a former manager no longer reads them. Who approved it stays in the history.
10. After that, hours are corrected with a **correction**: an entry that names the approved one, with hours below zero, on a day that is open. It takes that entry's job, cost, price and *Not billable*, and counts in the month of that entry in
    `psa_project_month`. The person enters it, or the project's manager or a project director for them; it is submitted by who entered it and approved by somebody else. It is allowed on a project that is over or cancelled, and for somebody
    who is inactive or no longer holds the job. Corrections stand on a timesheet of their own, so that submitting, approving or sending back one does not touch the ordinary hours.
    All corrections of an entry together take away at most its hours. Hours that were forgotten are an ordinary entry on an open day.
11. **Recalculate Cost**: a project accountant chooses a person and a day, and gives a reason. Every entry of that person from that day on gets its cost again by rule 2, but for the days that are closed. A
    correction follows the entry that it corrects. What was done is kept in `psa_cost_change`.
12. **Nothing with hours or expenses is deleted**: a job, person, rate card or project is made inactive, or the project cancelled. Taking a person off a job keeps their hours; drafts can still be submitted or cleared. Nobody deletes a submitted or
    approved timesheet or expense. A project accountant may change or delete a cost of a person; entries follow only through Recalculate Cost.

### Hours left

13. The project manager enters the hours left for each job. HotPSA keeps done + hours left as the **expected total**, and the day. From then on, hours left = expected total − done, at least zero: new hours
    come out of it by themselves.
14. Without an estimate, hours left = budget hours − done, at least zero, and the job says *Not estimated*. With or without one, a correction leaves the hours left as they are: the hours that it takes away are not still to be done. Who moves hours to another day of the same job by a correction enters the hours left again.
    An active job with neither budget hours nor an estimate, on a project that is neither over nor cancelled, says **Estimate missing**: nobody knows what is left, and that is not zero. Zero can be entered, as budget hours and as hours left.
    On a fixed fee this is a warning, and the job stands on *Estimates to Update*. On other projects it only says *No forecast*, warns nobody and stands on no list: many of them have no budget, and need none.
15. When done is above the expected total, the job says *Used up*. Otherwise, when the estimate is more than 14 days old and hours were added since, it says *Out of date*. Both stand on the project manager's list *Estimates to Update*.
16. **When a project is over or cancelled,** hours left are zero, and of the expenses only the approved and submitted ones count, no longer their budget. Who completes a retainer before its contract ends is asked for the day on which it ended; that
    becomes the end of the contract. A Completed project can be opened again and gets its estimates and budgets back; an end of contract is set again by hand. Closed and Cancelled cannot be opened again.
17. **Cost left** = hours left × the average cost of the approved hours of this job on this project. Where these come to zero it is the usual cost of the job, and the forecast says *estimated*. Amount left =
    hours left × the job's bill rate; zero when it is not billable.

### Earned, and the forecast

18. | | Earned so far | Revenue when it is done |
    |---|---|---|
    | Time and materials | approved amount, at most the cap | approved + submitted + amount left, at most the cap |
    | Fixed fee | contract value × approved hours ÷ (done + hours left); the whole contract value when it is over | contract value |
    | Retainer | monthly fee × months so far | monthly fee × months of the contract |
    | Non-billable | 0 | 0 |

    The hours of every job count in the share of a fixed fee, also those that are not billable. With none done and none left, nothing is earned before the project is over.
    **While a job says *Estimate missing*** (rule 14), the project says so too, in its own page, in *Projects* and in *Project Margins*; the page names the job. It then shows no cost left, no cost when done, no revenue when it is done and no forecast margin, whatever its kind, and a fixed fee shows no *earned*. What is known stays, as far as rules 24 and 25 allow: cost so far, and what time and materials or a retainer earned. The fee and the contract value that stand
    now count for the whole contract. A monthly fee that changes on the way is a new project until 0.3, and the page says so.
19. **Months** are counted by the day: of each calendar month, the days of the contract in it ÷ the days of that month. *So far* ends with today, and never after the end of the contract. A retainer needs both dates.
20. **Rebilled expenses** are added to both columns, for every kind of contract: the approved ones to *earned*, and the larger of budget and approved + submitted to the forecast. They do not count toward the cap. A switch for that comes with billing, in 0.3.
21. **Cost so far** = approved cost of hours + approved expenses. **Cost when it is done** = approved and submitted cost of hours + cost left + for each of the two expense budgets the larger of budget and approved + submitted.
22. **Forecast margin** = revenue when it is done − cost when it is done; in percent of that revenue, and empty when that is zero. It stands beside the **budget margin**: the same sum from the budgets alone, with the cost
    that each job had when it was added. It is empty while an active job has no budget hours.
23. *Margin so far* = earned − cost so far. It is shown for time and materials and retainers only. For a fixed fee it says the same as the forecast, or misleads.
24. **When a cost is missing** on an approved or submitted entry, or for hours left, the project says *Cost incomplete* and shows no cost so far, cost left, cost when done, margin so far or forecast margin. The budget margin stays, unless a job with budget hours had no usual cost when it was added. Then it is
    empty too, until a project accountant enters the cost of an hour for the budget.
25. An **Unconfirmed** project earns nothing yet, whatever its contract says, also not its rebilled expenses. Its forecast is shown, unless rule 18 empties it.
26. Who **cancels** a project enters the final amount that the customer still pays, zero if nothing. It is then both the earned and the expected revenue; rebilled expenses are in it.
27. **Hours included** in a retainer are for a whole month, and by the day in a month that the contract covers in part (rule 19). `psa_project_month` shows approved and submitted hours over them, and `psa_month_cost` their cost, at the average cost of that month's
    hours. Unused hours do not move to the next month. Charging for them comes with 0.3.

### Notices

28. The project manager is told once when done reaches 80 %, and once when it reaches 100 %, of the budget hours. Done counts here only the hours of jobs that have budget hours; so does the share on a dashboard and on the page, which names the hours outside the budget beside it. When one booking passes both, only the second is sent.
29. Once when the forecast margin falls below the target, and again only after it was back above it. It goes to the manager of that project and the project directors, and only to those who see its cost. It names the project and no number. An empty forecast margin is on neither side: nothing is sent, and for the next notice the side on which it stood before counts. Lists and dashboards do not go by that side: there the project says *Estimate missing* or *Cost incomplete*, and never *below target*.
30. On Monday at 9, in the company's time zone, the people who are active, on a project under way, and have not submitted everything of last week are reminded. A list *Not Submitted* shows a project manager who it is. Where nothing runs by a schedule, an administrator starts this with *Ask for a Week*; until then the list says that the week was not asked for, and not that nobody is missing.
    For a week in which every day is closed only those are reminded who have hours that are draft, rejected or sent back: they can still submit them (rule 7), and until then the hours count nowhere. Who has no hours in it cannot enter any, and is not asked.
    Who did not work chooses *Nothing to book this week* in My Week; the manager of a project under way that they are on, or a project director, can do it for them. It holds for the whole week and all projects, says who set it, and can be set for the coming week. It can be set only
    while the week has no ordinary hours, and the person can take it away; ordinary hours booked after all take it away as well. A correction in that week does neither. Who is marked stands on no list, is not reminded and is not counted on a dashboard.
31. The marks of rules 14, 15 and 24, and on which side of 80 %, 100 % and the target a project stands, are stored, because the platform does not filter on a formula. They are worked out again when hours, estimates, expenses, cost or the contract
    change, and every night. What follows from the target stands in `psa_project_cost`.
32. The hours of one person on one day are at most 24 over all projects, also when two windows save at once. A day after the Sunday of the current week is refused. How far back hours may go is decided by closing days (rule 7). Corrections are not limited.
    Somebody inactive is put on no job and books no hours.
33. **The budget as it was agreed**: when a project is confirmed for the first time, its contract value, its cap and the budget hours of each job are kept beside the current ones, and nobody changes them. Where the two differ, the page shows both: *450 h, originally 400*. For a job that is added on that same day, the budget hours it is given first are kept; so are a contract value and a cap that are first entered on that day. A job added later has none, and the page says *originally none*.
    A project that is created or imported as confirmed counts as confirmed on that day, which leaves time to add its jobs. Opening it again keeps the first values. Who sees the current values sees these. Who may change the current ones stays as it is.

## Screens

**My Week** is the record of one week of one person, built from the platform's own blocks. The menu opens this week; *My Weeks* lists the others. It has one row for each job that the person holds on an open project, and for each job with hours of
theirs in that week: seven days, the total and the state. *Save* stores all rows at once, or none: a refusal says why, and keeps what was typed. Emptying a cell deletes the entry. A second ordinary entry of one person for the same job and day is refused,
also when two windows save at once. Corrections are not shown here. *Submit Week* submits every timesheet of that week, and says for each project that was refused why. A row that is submitted or approved cannot be typed in. All jobs are there without
being added, so no button *same rows as last week* is needed. Below stands *Notes*: the entries of the week with *Notes* and *Not billable*. On a phone a row opens as a form with its seven days.

- A cell takes `1.5`, `1,5` and `1:30`. The totals follow when it is saved. *Hours a week* of the person stands above the rows, and stops nobody from submitting.
- A row that was rejected or sent back shows the reason and can be typed in at once. Hours on a closed day are refused when they are saved, and the sentence names the day through which time is closed.
- Above the list *Notes* stands: *What you did. The customer may read this on the list of billed hours.* There is one field for it, and not a second one for remarks that stay inside.
- The entries stay the truth. A row is a copy of them for typing: saving it writes the entries through the same rules as any other way, and whatever else changes an entry writes the row again. Every night the rows are compared with the entries, put right,
  and a difference is logged.
- The week is made when it is opened: *My Week* in the menu makes last week, this week and the next where they are missing, and every week since the person's latest one, but for weeks in which every day is closed. It works the rows of this week out again, and opens it. So somebody who was away for three weeks can fill in all of them, also where nothing runs by a schedule.
  Saving hours, the night, and somebody in *People* who becomes active and has a user make them ahead as well. Without a job a week has no rows, still opens, and says why it is empty. Who is put on a job gets a row for it at once in
  last week, this week and the next, but for a week in which every day is closed, so that hours can be added later. For an older week an entry from the list makes the row, as it does in any week without one. A week that exists is not one that was asked for: *Not Submitted* and the reminder
  stay as rule 30 says.
- Only the person reads their rows. A manager sees hours as before, by timesheet.

![My Week of a consultant: three jobs, seven days, the total of each row, Save and Submit Week, and the notes below.](images/my-week.png)

**A project** begins with what was earned, what it cost, and the forecast beside the budget. Below are the jobs with their hours and estimates. Who does not see cost sees hours against budget, the contract and what was earned.

![A project seen by somebody with *sees cost*: earned 24,000, cost so far 16,000, forecast margin 20,000 or 33.3 % beside a budget of 46.7 %, and its jobs.](images/project.png)

![The same project without *sees cost*: no cost and no margin.](images/project-without-cost.png)

**Projects** gets the column *budget used* and the marks of rule 15. **Project Margins** is a list beside it: project, manager, earned, cost so far, forecast margin, budget margin, and the marks of rule 24 and of the target. It holds the projects
whose cost its reader sees. No number or mark of cost is copied onto the project.

**Two dashboards**, both called *Overview* in the menu. Each position has one of them and lands on it. A team member has none and lands on My Week.

| | Project Manager: the projects they manage | Project Director, Project Accountant, administrator: all projects |
|---|---|---|
| 1 | timesheets that wait for them, the oldest first | timesheets that wait, by approver, the oldest first. Not for a project accountant, who approves nothing |
| 2 | active projects that are past their end or end within 30 days | the same |
| 3 | people of their projects who did not submit last week | the same for everybody |
| 4 | share of the budget hours used, by project, the highest first | the same |
| 5 | | hours submitted and approved in each of the last 12 weeks, billable and not billable |

- Lists come first, also on a phone. Every item leads to something to do and opens the rows behind it. There are no charts to look at only, so no projects by status and no largest projects.
- **Draft hours count nowhere here**, and a manager does not read the drafts of others. Weeks run from Monday to Sunday.
- **Not submitted** is the list of rule 30: somebody who booked nothing has no timesheet and still counts. The number comes from that list and is not worked out a second time.
- **Billable** is an hour when the project's billing type, the job and the entry all say so.
- **Budget** means budget hours, never money: a share of money beside the contract value would give the cost away. A project without budget hours shows nothing, not 0 %.
- **No cost and no margin**, for nobody. To somebody without *sees cost* the platform would show *0 projects below the target*, which is wrong and sounds good. Margin stands in *Project Margins*.

**The name in the app** is *Projects & Time*, because employees do not know the word PSA. HotPSA is the name of the product and stands on the marketplace. All positions begin with *Project*, so that
an administrator with several apps can tell them apart: `psa_delivery_lead`, the delivery lead of the examples, is shown as *Project Director*, and `psa_finance`, their Finance, as *Project Accountant*. *Project Finance* would be read as the financing of large works.

**Languages:** the interface is in English and, from the first release, in Simplified Chinese. It is translated once, when all screens are there and before the acceptance. Jack chose so on 2027-01-01: 「在最终验收前加一张翻译卡」. The manual, the page on
the marketplace and the sample data are in English.

**Colours:** each family of objects has one in the menu and on its records: projects teal, people purple, time orange, customers blue, money green. Red is kept for alerts.

**Sample data** shows a company at work: people, staffing and weeks of hours counted back from the day of the installation, with timesheets in each state. No demo job has only one person on it, since its cost would give away what that
person costs.

**Import** from spreadsheets: customers, people, cost of people (project accountant), rate cards, projects, jobs on projects, people on projects, and the hours approved before the company began with HotPSA. Without those the forecast of a project that is half done is wrong from the first day. A second import of the same file changes nothing.

## What the host has to know

Nothing for My Week: it runs no code in the browser and needs no setting. A page with code would need `OS_PAGE_REACT_ENABLED=true`, which the cloud does not set, because it would let every app of every customer run code there.

**Where nothing runs by a schedule**, as on the free plan of the cloud, booking, approving and the numbers of this phase work all the same. What differs:

- Nobody is reminded on Monday until an administrator chooses *Ask for a Week* (rule 30).
- *Out of date* (rule 15) appears with the next booking on that job, and not on the 15th day by itself.
- What the night puts right, if something was changed past the app, waits for *Run the Nightly Run Now*.

A retainer earns by the day (rule 19). Before retainers can be chosen, what they earned has to be right without the night too.

## Not in this phase

| | When |
|---|---|
| Billing, billing batches, adjustments, charging hours over, whether rebilled expenses count toward the cap, a monthly fee that changes, prices that begin on a day, taking prices again in bulk, a price of one person, receipts | 0.3 |
| Bookings, leave, open jobs, utilization, the share of a person that is available | 0.4 |
| On the Overview: staffing, amounts to bill and the revenue forecast, with the phases that bring them; AI that drafts | 0.3 to 1.0 |
| Several currencies, month-end closing of revenue, paying expenses back to employees | not before 1.0 |

## Left open by the product design, and agreed here

| | Agreed |
|---|---|
| Does an Unconfirmed project earn? | No. Its hours cost, and it earns from the day it is confirmed, for all hours so far (rules 6, 25) |
| What does a cancelled project earn? | What is entered as final amount (rule 26) |
| Who approves a project manager's own hours? | A project director (rule 8). Today it is an administrator |
| Is the first month of a retainer a whole one? | By the day (rules 19, 27) |
| Does a project manager see the money of a project on which they are only on the team? | The Chinese original said *own projects*, which left this open. Agreed: bill rates, contract value, earned, revenue when it is done and expenses yes, as in 0.1; cost and margin never. Closing these too means keeping them apart from the project as well |
| Where does the forecast margin of all projects stand? | In a list of its own, *Project Margins*, and not as a column of the project list, as the Chinese original had it: so cost cannot leak through the project |
| May a month be closed while hours in it still wait? | Yes, and they can still be approved (rule 7). Otherwise a week with the end of a month in it is stuck |

## How it is cut into cards

The issues whose titles begin with *Step 1* to *Step 10*. A step starts when every card of the step before is merged and `main` is green; the cards of one step can run side by side. The order is Jack's wish of 2027-01-01:
「并发5 或者 10 都可以，前提是开发不能乱，按阶段按步骤推进」. What follows the first release has titles that begin with *Later*.

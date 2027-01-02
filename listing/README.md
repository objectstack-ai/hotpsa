# HotPSA

Run client projects in one place: who works on them, the hours they book, and who approves those hours. HotPSA is made for small and
mid-size IT services and consulting firms that keep this in spreadsheets today. It works on its own, with no CRM needed.
After you install it, HotPSA appears in the list of apps as *Projects & Time*.

> **Beta.** Try it with the sample data first. The user interface is in English.

## What you can do with it

- **Customers and contacts**: a short list of who the work is for.
- **Projects**: presales, delivery or internal work, from the first talks to closed. What was agreed when a project was confirmed stays beside what holds today.
- **Project margins**: what each project has cost so far and what is left of its contract value, for those who may see it.
- **Jobs**: what you sell on a project, such as architect or consultant, each at its own price and with its own budget of hours. It shows which of its hours are approved, which wait for approval, and which are not submitted yet.
- **Hours left**: the project manager enters how many hours a job still needs, and booked hours come out of it by themselves. A list shows the jobs whose estimate is used up, out of date or missing.
- **Staffing**: who works on which job of a project, and in what responsibility.
- **People**: who works for you, and their hours a week.
- **Cost of people**: what an hour of each person costs, from a day on. Of the positions, a project accountant alone sees it. Who has none costs the usual cost of the job.
- **Rate cards**: the usual price and the usual cost of an hour of each job. Hours keep the price they were booked at. One that was typed wrongly can be put right, also for hours that are booked but not submitted.
- **Time**: people book hours by project, job and day, and submit their week. The project manager approves it. Only approved time counts, and nobody approves their own.
  Who may approve a timesheet can also send it back after that, with a reason.
- **Expenses**: people enter what they paid for a project, and the project manager approves it. Expenses do not count in a project's cost or margin yet.
- **Closed time**: once a month is reported, close time through its last day. Nobody adds, changes or deletes hours or expenses up to it any more.

## Who sees what

Give each person one of these positions after you install HotPSA:

| Position | Can |
| --- | --- |
| Project Accountant | read every project, timesheet and expense, see cost and margin, keep the people, what they cost and the rate cards, close time, and decide who else sees cost |
| Project Director | read and edit every project, approve the project managers' own time and expenses, keep the people and the prices on the rate cards; cost and margin only with *Sees Cost* |
| Project Manager | open projects, add their jobs and staff them, approve their team's time and expenses, see prices; cost and margin only of the projects they manage, and only with *Sees Cost* |
| Project Team Member | read the projects they are staffed on and enter their own time and expenses; prices, cost and margin stay hidden |

## Start in four steps

1. Install HotPSA, with its sample data if you want to look around first: three customers with contacts, a set of rate cards and a few projects.
   No sample people or hours are added, and without sample data every list starts empty.
2. Invite your people, and give each one a position from the table above. An administrator without one sees no prices, cost or margin.
   Add each of them under *People* too: only who is there can be put on a job and book hours.
   Before you add rate cards of your own, give yourself the position Project Accountant: without it the form does not show both rates, and a new card cannot be saved.
   An administrator who holds one of the other positions also needs Project Accountant to set *Sees Cost* on a person.
   To let a project manager or a project director see cost and margin, tick *Sees Cost* there. Whoever sees the cost of a project
   can work out what a person costs, at once where one person alone does a job.
3. Open a project, choose its project manager, add its jobs from the rate cards, and put people on them.
4. Ask one of them to book a day and submit the week, and approve it in the Inbox.

HotPSA needs no credentials and connects to no outside service.

## Good to know

- *Gross margin* is the contract value less the cost of hours so far, without expenses. While a project is still running it reads too high, so do not rely on it before the project ends.
- Hours keep the cost that they were booked at. Enter a new cost of a person before hours of its days are booked.
- On the free cloud plan nothing runs by a schedule. There an administrator chooses *Ask for a Week* to remind people who have not submitted their hours.
  Booking, approving and margins work as everywhere.
- Invoices, tax and payments stay in your accounting software.

## Licence and help

HotPSA is open source under the [AGPL-3.0](https://github.com/objectstack-ai/hotpsa/blob/main/LICENSE).
Questions and faults go to [GitHub Issues](https://github.com/objectstack-ai/hotpsa/issues).

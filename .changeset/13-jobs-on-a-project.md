---
"hotpsa": minor
---

**A project has jobs, and a job carries the price.** A job is the capacity in which people work on a project, such as architect or consultant.

- On a project, add its *Jobs*. Each takes its name and its bill rate from a rate card, and both can be changed for this project. It says whether the customer pays for it, and how many hours are planned.
- Put people on a job under *Project Members*. Somebody with two jobs on a project has two rows. Without a job they are on the team and read the project, and cannot book hours.
- **Only who is in *People* can be put on a job or book hours.** The message says who adds them: a project director or a project accountant.
- Hours are booked on a job. With one it is filled in, with several the person chooses. They keep the price of the moment when they were booked, and take another one with another job, project or day.
- Hours are billable when the project's billing type, the job and the hours themselves all say so. Hours on an internal project, or on one without a billing type, are not. Who books ticks *Not Billable* for hours that the customer should not pay. Another billing type, or *Billable* on a job, holds for the hours so far too, also approved ones and those on closed days, however many there are.
- A project that was called Draft is now **Unconfirmed**. Hours can be booked on it, and no longer on a Closed or Cancelled one.
- **What was agreed at the start stays.** When a project is confirmed for the first time, its contract value, its new *Billing Cap* and the budget hours of its jobs are kept beside the current ones, as *Original Value*, *Original Cap* and *Original Hours*. What is first entered later on that day is kept too. Nobody can change these copies.
- **A timesheet shows *Amount at Bill Rates* and *Not Billable Hours*** in place of *Amount to Bill* and *Billable Hours*: its hours at the prices of their jobs, without those marked *Not Billable*. It stays what was approved. What the customer pays is *Billable Labor* on the project.
- On a Closed or Cancelled project, hours that stand there can be taken back, and no more are added to them.
- Each job also keeps the usual cost of an hour of the day when it was added, under *Job Costs*. A project accountant alone sees and changes it. Nothing counts with it yet.

**A rate card** is one job with its usual bill rate and its usual cost an hour. Seniority, unit, *Internal* and the two dates are gone; a card that is no longer used is made inactive. A usual cost is no longer required: hours on a job without one have no cost.

What to do on a test installation, where hours were booked before this update:

- Nothing is carried over. The rate card and *Billable* of a project member are gone, and so is the daily rate of a card: **a card that held the rate of a day now holds it as the rate of an hour. Divide both rates by eight.**
- Add everybody to *People*, add the jobs to each project, and put its people on them. Until then they cannot book on it.
- Hours from before have no job. They keep their cost and their price, and no longer count in *Billable Labor* of their project, which adds up the jobs.
- The contract value of projects that are under way already is not kept as agreed at the start.
- *Billable* of an hour is worked out when it is read, so a list or a report of yours cannot filter, sort or group by it. Use *Not Billable*, or *Billable Labor* of the project.
- A view, a report or an integration of yours that reads the rate card of a project member has to read the job (`psa_project_job`).

It is simpler to start with an empty database.

---
"hotpsa": minor
---

**A job shows how many hours are left**, and what its estimate is worth:

- A project manager presses *Estimate Hours Left* on a job of a project that they manage, and enters how many hours it still needs. A project director can do it on every project. Zero can be entered.
- *Hours Left* then goes down by itself as hours are submitted. Without an estimate it is the budget hours less those that are approved or submitted. *Expected Hours* and *Estimated On* stand beside it. Everybody who reads the job reads them. *Amount Left* is for those who see prices.
- *Estimate* says what to think of it. *Not Estimated*: the number comes from the budget. *Used Up*: more hours are done than were expected. *Out of Date*: the estimate is more than 14 days old, and hours were added since. *Estimate Missing*: a job on a fixed fee has neither budget hours nor an estimate. *No Forecast*: the same on any other project, where it is no warning.
- *Estimates to Update*, a new entry in the menu of project managers, lists their jobs that say *Used Up*, *Out of Date* or *Estimate Missing*. Project directors have *All Estimates to Update*.
- On a completed, closed or cancelled project no hours are left. A completed project that is opened again has its estimates back.

**The cost of a job** shows *Approved Cost*, *Submitted Cost* and *Cost Left* to whoever sees the margin of the project. Cost left counts with the average cost of the approved hours of the job. While none are approved it counts with the usual cost of the rate card, and *Cost Left Is Estimated* is ticked. A cost that is not known is empty, and not zero. None of it is in the gross margin yet.

A project accountant can change after how many days an estimate is old, as *Estimate Old After (Days)* under *Closed Time*.

The nightly run now also works out the hours left of each job on a project that is not over. Where nothing runs by a schedule, as on the free cloud plan, *Out of Date* appears with the next booking on the job, or when you choose *Run the Nightly Run Now* under *Project Margins*.

For integrations: writing `hours_left` of a job enters a new estimate, dated today, also when the number is the same. So does an import with the column *Hours Left*. Writing it empty goes back to the budget hours.

On a test installation with data from before this update, choose *Run the Nightly Run Now* once to fill in the hours left. The cost of hours booked before is missing from *Approved Cost*, *Submitted Cost* and *Cost Left* of their job, which therefore read too low. Start with an empty database if you need them right.

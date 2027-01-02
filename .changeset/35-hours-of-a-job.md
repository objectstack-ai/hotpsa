---
"hotpsa": minor
---

**A job shows its hours by the state of their timesheet**, on its page, in *Jobs* and on the project:

- *Approved Hours*, *Submitted Hours* and *Not Submitted*. The last are on timesheets that are a draft, were rejected or were sent back. Together they are all hours of the job, billable or not. Everybody who reads the project reads them, team members too.
- *Approved Amount* and *Submitted Amount*: those hours at the prices they were booked at, without hours marked *Not Billable*. Only who sees prices sees them. They are worked out when they are read, so a list cannot be sorted or filtered by them, *Approved Amount* included. Both are zero while the job is not billable, or while its project is non-billable or has no billing type.

**HotPSA asks before it changes hours that are there already.** *Billable* of a job and the billing type of a project hold for all hours so far, also approved ones and those on closed days. So they can no longer be changed in the form or in a list once the job or the project exists:

- On a job, choose *Make Not Billable* or *Make Billable* in the menu beside *Edit*.
- On a project, choose *Change Billing Type* there. To turn an internal or presales project without a billing type into a delivery project, choose its billing type first and change *Kind* after that.
- The billing type can no longer be emptied on the screen. *Non-billable* has the same effect.
- Each says what it changes, and *Cancel* leaves everything as it was. Who may edit the project may do it, as before.
- An import or an integration of yours can still set both, and is not asked.

On a test installation with hours from before this update, the hours of a job stay empty, its amounts can be too low, and *Billable Labor* of a project can be too low, until hours on each job change. `os migrate summary-nulls --apply` fills the sums. It is simpler to start with an empty database.

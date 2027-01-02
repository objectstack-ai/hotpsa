# Trials for phase 2

Tried on 2027-01-01 with HotPSA 0.1 on ObjectStack 19.1.0, built and started as a customer does, on PostgreSQL 16. The code was thrown away: it shows that the platform can do it, and is no part of the app.

| Question | What was done | Result |
|---|---|---|
| Can a week be typed into a grid? | A page of `kind: 'react'` with 5 rows and 7 days. A browser filled in 25 cells as a team member; each was saved when it was left | All 25 were stored 2.8 seconds after the first key, on five timesheets and not more. Needs `OS_PAGE_REACT_ENABLED=true` |
| Can it be typed without a page with code? (2027-01-02, because the cloud runs none) | The record page of a week with the block `record:line_items` over rows with seven days. A browser filled in 20 cells, as a person who may not add or delete rows | One call stored all rows. A hook that refused one row stored none, its sentence stood above the rows, and what was typed stayed. A submitted row could not be typed in. The menu opened the person's own week. A column of numbers read `1,5` as 15 without a word, so the days are text that a hook reads |
| Can totals be worked out by the platform: entry → job → project? | Sums with a filter on the entry, stored expressions on the job, sums of those on the project, formulas above them. Hours were booked, submitted and approved by three people over HTTP | Examples 2 and 7 came out to the cent. The state of the timesheet has to be copied onto its entries: a sum filters only on its own rows |
| Can cost be opened by a second position? | A project manager whose set closes the cost fields, with and without a set that opens them | Without it neither the cost nor any formula that reads it is in the answer. With it both are |
| Can cost be kept in records of its own, shared with chosen people? | A record beside the project with a list of readers, a record under it for the job with the sum of the entries' cost, and a formula that reads the contract value from the project | Who was not on the list got *not found*, and none of the rows below. Who was on it read 1,000 − 160 = 840. Taken off, it was *not found* again. A reader could not add others |
| Does a set that is silent close a field? | A team member read a project with new cost fields that their set does not name | No: the cost was in the answer. Hence the test in *Who may see and do what* |
| Months by the day | A formula over five pairs of dates, one in a leap year | Right with `getDate()`. `getDayOfMonth()` counts from 0 and gives 1.0127 in place of 1.0161. Rounding the months to six decimals already costs a cent |
| The name *role* | `os validate` | Refused for objects, fields and labels: it is kept for permissions. Hence *job* |
| A hook that copies the state onto the entries | ran as the system | It still carries the user who caused it, so the lock on submitted entries refused it. The lock has to let this one field through |

Not tried yet, and to be tried by the card that needs it: the list of readers following *sees cost* and the manager by itself, keeping an approver from deciding what they entered for somebody else, the history of a record for somebody who may not see a field, the import of linked rows, the grid at 40 people at once, two rows saved while an entry of them changes elsewhere, a menu that finds the week of today, and five rows on a phone with the time it takes.

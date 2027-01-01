---
"hotpsa": minor
---

Time can be closed through a day, and an approved timesheet can be sent back.

**Closed time.** A project accountant opens *Closed Time* in the menu and chooses *Close Time*. The dialog lists the timesheets up to that day that are not approved yet. The day is yesterday at the latest.

- Up to and including that day nobody adds, changes, moves or deletes hours, administrators included. The message says through which day time is closed.
- What was entered before can still be submitted, approved or rejected.
- To correct hours on a closed day, a project accountant chooses *Open Time Again*. The dialog names the first and the last day that open again. Close time once more afterwards.
- The history of *Closed Time* shows each change and who made it.
- Only the position Project Accountant closes and opens time. An administrator needs that position too. In a permission set of your own, give the capability *Close Time* (`psa.close_time`) and the right to read *Settings* and all timesheets: the dialog lists only what its reader may see; the menu entry shows only to the position.

Nothing is closed after the update. Clearing the sample data keeps the settings, and with them the closed day, and counts them as one error.

**Send Back.** The project's manager or a project director chooses *Send Back* on an approved timesheet and gives a reason. It goes back to Draft, its hours no longer count until they are approved again, and the person is told why in their notifications.

- Nobody sends back their own hours, or a timesheet that they created for somebody else. With no manager and no project director left for it, an administrator does it.
- A timesheet with hours on a closed day stays approved until that day is open again. So does one on a Closed or Cancelled project, where it could not be submitted again.
- After a change of manager, the previous one can no longer send a timesheet back. The new one does not find the timesheets that were approved before the change, so a project director sends those back.

*Settings* also holds after how many days an estimate is old, 14 unless you change it. Nothing reads it yet.

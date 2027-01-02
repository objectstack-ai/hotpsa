---
"hotpsa": minor
---

**Hours of one person on one job and one day stand in one time entry.** A second one is refused, and the message names the hours that are there: change those instead. This holds in an import too. Entries that were there twice before this update stay as they are, until somebody changes the hours of one. Then the others have to be deleted or moved to another day first.

**A timesheet goes with its last hours.** When somebody deletes the last time entry on a timesheet, or moves it to another week, the empty timesheet is deleted too. One that was rejected or sent back goes a moment after the save, so it stays when that save puts other hours on it. It stands in the recycle bin. To bring such an entry back, restore the timesheet first and then the entry, on the same day: the night deletes a rejected one that is still empty. A timesheet without hours can no longer be submitted, and so not in the call that creates it.

**HotPSA prepares the weeks that people will fill in.** It is the groundwork for the coming page *My Week*, and no screen shows it yet. Everybody who is active in *People* and has a user gets last week, this week and the next one, with a line for each job that they are on. *All Weeks* shows these weeks. They are not asked for before Monday, and *Not Submitted* does not show them. Of the lines everybody finds their own alone, administrators included. Changes of a line stand in the audit log, which administrators read, as those of time entries do.

Two things are new in Setup:

- The capability *Fill In My Week*. Each of the four positions gives it. If you have made a permission set of your own for people who book hours, add it there, and with it the right to read and to edit *Row of My Week*, limited to the person's own.
- The job *Check of My Week*, every night. It makes the coming weeks and compares the lines with the time entries. Where one does not match, it puts it right and writes a warning into the log of the server. On a plan that runs no scheduled work nothing is lost: the weeks are also made when hours are saved.

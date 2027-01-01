---
"hotpsa": minor
---

A week of time belongs to the person who worked it, and the approver decides exactly what was submitted.

- Only the person enters, changes, moves or deletes their hours and changes their timesheet, whoever else the timesheet is shared with. Administrators still can.
- Approvers read a timesheet and approve or reject it. *Edit* no longer shows there for them. When something is wrong, they reject it, and the person corrects it.
- Hours that are saved in the moment a week is submitted are either in it or are refused with a message. Each submission asks for one approval.
- A submitted or approved timesheet keeps its person, project and period. To correct a submitted one, recall it. A status of *Draft* can no longer be set by hand while it waits. If a submitted timesheet has no approval waiting, an administrator can reject it, and the person then opens it again.
- When the same timesheet or time entry is changed in two places at once, the second change can be refused with the request to load it again.

An integration that writes hours or timesheets for other people has to sign in as an administrator. It may now get the answer 409 when two of its calls change the same timesheet in the same moment, and can send the second one again.

---
"hotpsa": minor
---

A week of time belongs to the person who worked it, and the approver decides exactly what was submitted.

- Only the person enters, changes, moves or deletes the hours on a timesheet they created, whoever else it is shared with. That holds for administrators too.
- **Hours for somebody else:** an administrator of the platform chooses *New Timesheet for Somebody Else* under *My Timesheets*, picks the person, the project and the period, and adds or imports the hours on it. The person submits it, and somebody other than that administrator approves it. When the person already has a timesheet for the project and period, only they can add the hours. The same holds for timesheets from before this update that show nobody in *Entered By*.
- Hours stay with who entered them. An entry never moves to the timesheet of another person. On a timesheet that somebody else created, only that user can move it, and only to another one that they created for the same person. Otherwise delete it, and enter it again where it belongs. The person of a timesheet can change only while it holds no hours.
- Approvers read a timesheet and approve or reject it. *Edit* shows there only for the person and for administrators. When something is wrong, the approver rejects it, and the person corrects it.
- Hours that are saved in the moment a week is submitted are either in it or are refused with a message. Each submission asks for one approval.
- A submitted or approved timesheet keeps its person, project and period. To correct a submitted one, recall it. If a submitted timesheet has no approval waiting, an administrator can reject it, and the person then opens it again. Nobody approves their own there, or one they created for somebody else.
- An entry from the recycle bin comes back only while its timesheet still has the person, project and period that it was entered for, and only where the administrator who restores it may enter hours. Otherwise the person enters it again. A deleted timesheet comes back with all its hours.
- When the same timesheet or time entry is changed in two places at once, the second change can be refused with the request to load it again.

**An integration that writes hours for other people** has to sign in as an administrator of the platform, create the timesheet with the person as its owner, and name that timesheet in the field *Timesheet* of every time entry. Without that name the hours are booked as the administrator's own. It may get the answer 409 when two of its calls change the same timesheet in the same moment, and can send the second one again.

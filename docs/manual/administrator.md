# For the Administrator

Set HotPSA up for your company, bring your people in, and keep it going.

After you install HotPSA it stands in the list of apps as *Projects & Time*. What you set up yourself is under **Setup**: press the name of the app at the top left to go there and back.

## The First Steps

Do them in this order. Each one is needed by the next.

1. **Give yourself the position Project Accountant.** In **Setup** open **Positions**, then **Project Accountant** and the tab **Members**. Press **Add members**, tick your name and press **Add**. Without a position an administrator sees no price, cost or margin.
2. **Set the currency and the time zone.** They are in **Setup** under **Company Settings › Language & Region**. Do it before the first price: the page says when the currency can no longer be changed. The time zone decides which day is today, and when Monday morning is.
3. **Create your people's accounts.** In **Setup** open **Users**, press **Create User**, and choose their **Position** there. Leave the password empty to have one made.
4. **Add each of them under *People* too**, in *Projects & Time*. Only who is there can be put on a job and book hours.
5. **Make your rate cards**, one for each job that you sell. [For the Project Accountant](project-accountant.md) says what goes on them.

Then a project manager opens the first project: see [For the Project Manager](project-manager.md).

## The Four Positions

| Position | For whom |
| --- | --- |
| [Project Team Member](project-team-member.md) | everybody who works on projects and books hours |
| [Project Manager](project-manager.md) | who runs projects and approves their team's hours |
| [Project Director](project-director.md) | who answers for all projects |
| [Project Accountant](project-accountant.md) | who keeps rates and cost, and decides who else sees them |

Somebody can hold several positions, and may then do what any of them allows.

An administrator can give any position, also to themselves. So the rule that hides cost from you keeps it out of sight. It does not lock you out. It is also the way back when the only project accountant leaves.

## Who Sees What Was Changed

**Activity** on a record says who changed what, and when. On hours, timesheets and expenses it depends on the position:

- **Project managers and team members** see when one was submitted, approved or rejected. Why one was sent back stands on it. On a single time entry they read *No activity recorded*, because it is approved with its timesheet. Whoever took over a project finds no approvals from before their time there; **Approver** on the timesheet or expense names who was asked.
- **Project directors, project accountants and administrators** see every change. Ask one of them when you need to know who changed an entry.

## The Monday Reminder

On Monday at 9, in the company's time zone, whoever has not submitted all hours of last week gets one message.

This needs a server that runs scheduled work. The free plan of the ObjectStack cloud does not. There, open **Not Submitted** each Monday, choose **Ask for a Week**, and enter that Monday. Nobody is asked twice for the same week.

Booking, approving and margins work the same on every plan. What the nightly run would put right waits until you choose **Run the Nightly Run Now** in **Project Margins**. Without it a job says **Out of Date** only with the next booking on it.

## When Somebody Leaves

1. Have them submit their last hours, and have those approved.
2. Ask a project director or a project accountant to untick **Active** on them under **People**. What they booked stays.
3. Choose another project manager on the projects that they managed.
4. In **Setup** under **Users**, close their account. Do not delete it: what they booked and approved keeps their name.

## When an Approval Is Stuck

When a project gets another manager while hours or expenses wait, the waiting ones stay with the former manager. The person can choose **Recall** and submit them again: they then go to the new one.

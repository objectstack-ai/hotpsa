# For the Project Manager

Open a project, put your people on it, and approve their hours and expenses.

You see the prices on your projects. Cost and margin show only if a project accountant ticked **Sees Cost** for you, and only on the projects you manage.

## Open a Project

1. Press **New Project** under **All Projects**.
2. Choose the **Kind**: *Delivery* for paid work, *Presales* for work on an offer, *Internal* for your own company. Every project but an internal one needs a **Customer**.
3. Choose the **Billing Type** of a delivery project: *Fixed Fee*, *Time and Materials* or *Non-billable*. Do not use *Retainer* yet: HotPSA cannot count a monthly fee, and the margin would be wrong.
4. Enter the **Contract Value**. The margin is measured against it.

A new project is *Unconfirmed*, and hours can be booked on it already. Set it to *Active* when the customer has confirmed. HotPSA then keeps what was agreed on that day beside what holds later, as **Original Value**, **Original Cap** and **Original Hours**.

From *Active* a project goes to *On Hold* and back, or to *Completed*, and from there to *Closed*. A completed project can be opened again. A closed or cancelled one cannot.

## Add Jobs and People

1. **Jobs** say what you sell on the project. Add one from a rate card. Name and **Bill Rate** come from the card, and you can change both for this project. Enter the **Budget Hours**.
2. **Staffing** puts people on a job. Choose the person, their **Responsibility** and the **Job**.

Without a job somebody can read the project but book no hours. Who does two jobs gets two rows. You are on the staffing yourself as soon as you are the project manager. Give yourself a job too if you want to book hours.

If a name is missing, the person is not under **People** yet. A project director or a project accountant adds them.

## Approve Hours

A submitted week waits under **Timesheets to Approve** and in your **Inbox**. Open it to see each day, then press **Approve** or **Reject**. When you reject, write why: the person reads it.

Only approved hours count in the cost of the project.

- **Approved by mistake?** Open the timesheet and choose **Send Back**, with a reason. It is a draft again, and its hours no longer count. This works only while none of its days is closed.
- **Your own hours** go to a project director.
- **You took over a project?** You can read and send back what was approved before your time.

- **Who changed the hours?** **Activity** on a timesheet shows you the approvals that you had a part in. A project director or a project accountant sees every change.

Expenses work the same way, under **Expenses to Approve**.

## See Where the Hours of a Job Stand

A job shows its **Approved Hours**, its **Submitted Hours**, which wait for approval, and those **Not Submitted**: on a draft, or rejected or sent back. Together they are all hours of the job. **Approved Amount** and **Submitted Amount** are the first two at their prices.

## Say How Many Hours Are Left

HotPSA knows what is done. Only you know what is still to come.

1. Open the job and press **Estimate Hours Left**. You find the button also in the menu of each line in **Jobs**.
2. Enter how many hours the job needs from now on, without those that are approved or submitted. Enter 0 if nothing is left.

From then on **Hours Left** goes down by itself as hours are submitted. Until you enter a number, it is the **Budget Hours** less the hours that are done. Under **Estimate** the job says what to think of it:

| | |
| --- | --- |
| empty | The estimate holds. |
| **Not Estimated** | What is left comes from the budget hours. |
| **Used Up** | More hours are done than you expected, and nothing is left. |
| **Out of Date** | You entered the number more than 14 days ago, and hours were added since. |
| **Estimate Missing** | The job has neither budget hours nor an estimate, and the project has a fixed fee. Nobody knows what is left. |
| **No Forecast** | The same on any other project. That is fine if you need no forecast there. |

**Estimates to Update** lists your jobs that say *Used Up*, *Out of Date* or *Estimate Missing*. Go through it once a week.

On a completed, closed or cancelled project no hours are left. When a completed one is opened again, its estimates are back.

Making a job inactive does not change its hours left. Enter 0 if nobody goes on with it.

## Change What Is Billable

On a job, choose **Make Not Billable** or **Make Billable** in the menu beside **Edit**. On a project, choose **Change Billing Type** there. Both change all hours so far, and ask first.

## Correct a Price That Was Typed Wrongly

You typed 15.00 for 150.00, and hours are booked already. Open the job and choose **Correct Rate** in the menu beside **Edit**.

1. Enter the **Wrong Price**, the **Right Price** and a **Reason**. If the old price was right until some day, enter that day under **Leave Out Hours Before**.
2. Press **Correct Rate**. HotPSA says how many hours of which days it will change, and changes nothing yet.
3. Enter that number under **Hours to Change**, and press **Correct Rate** again.

The job takes the right price, and so do its hours that carry the wrong one and are not submitted, also those on a closed day. Hours with another price stay as they are.

**Submitted and approved hours keep their price.** Reject a submitted timesheet, or send an approved one back, and choose **Correct Rate** again before the person submits it once more. If a day of an approved timesheet is closed, a project accountant first opens that day again.

If there are very many hours, HotPSA changes about 400 time entries and says how many hours are left. Choose **Correct Rate** again for those. What was done stands on the job under **Rate Changes**.

A price that is new from now on is no mistake: change **Bill Rate** with **Edit**. It holds for hours that are booked from then on.

## Who Has Not Submitted

**Not Submitted** shows who on your active projects owes hours of a past week. HotPSA reminds them on Monday by itself, or an administrator does. If somebody did not work that week, open the line and choose **Nothing to Book**.

## Stop Hours From Coming In

- **Lock Time** on a project: drafts can still be written, but nothing can be submitted.
- Untick **Active** on a job when nobody is to work on it any more.

HotPSA does not refuse hours when a budget is used up. Otherwise people would book them on another project.

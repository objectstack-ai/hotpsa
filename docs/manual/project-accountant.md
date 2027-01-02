# For the Project Accountant

Keep the rates, see what every project costs and earns, decide who else may see it, and close time.

You read every project, timesheet and expense, with its cost and margin. You do not approve hours.

## Rate Cards

A rate card is a job that you sell, such as *Consultant* or *Lead Architect*. It has a **Usual Bill Rate** and a **Usual Cost**, both for one hour. When a project gets a job, it starts with them.

- **The cost of an hour** is best worked out from a whole year: salary, taxes and benefits, divided by the hours that a person works for projects in that year. Leave out holidays, leave and days of illness.
- **The Usual Cost is for everybody who has no cost of their own.** Use the average of those who do the job.
- **An empty Usual Cost is not zero.** Hours on that job then have no cost, unless the person has one. The project says **Cost Incomplete** and shows no cost and no margin.
- **A new rate holds from then on.** Hours that are booked already keep the price and the cost they were booked at. If the price of a job was typed wrongly, its project manager or a project director puts it right. **Rate Changes** shows you each time.
- **A job you no longer sell:** untick **Active**. Projects that have it keep it.

## Cost of People

Under **People**, **Cost of People** holds what an hour of each person costs, and from which day on. Of the positions, yours alone sees it. Somebody without a cost there costs the usual cost of the job.

When a salary changes on 1 April, press **New Cost of a Person**, choose the person, enter 1 April under **Valid From** and the new cost of an hour. Leave the old line as it is: it holds for the days before.

⚠️ Enter it before hours of its days are booked. Hours that are booked already keep the cost they have, also when you change or delete a line.

## Project Margins

**Project Margins** lists each project with its **Labor Cost**, **Gross Margin** and **Gross Margin %**. Open a line to see the jobs and the timesheets behind it.

⚠️ While a project is running, its margin reads too high: the cost of the work that is still to come is not in it. [What the Numbers Mean](numbers.md) explains it.

**When a project says Cost Incomplete**, submitted or approved hours on it have no cost:

1. Find them in **All Time Entries** with the filter **Cost Comes From** is *None*.
2. Enter the missing cost, under **Cost of People** or on the rate card.
3. Tell the person the days. Their timesheet is rejected, or sent back if it is approved already. They set a rejected one back to Draft, delete those hours, enter them again and submit the week.

This does not work on a day on which time is closed, or on a Closed or Cancelled project.

## When an Estimate Is Old

Project managers enter how many hours a job still needs. After 14 days with new hours the job says **Out of Date**. You can choose another number of days, as **Estimate Old After (Days)**, under **Closed Time**. It holds for a job from its next booking on, or from the next night.

## Who Else Sees Cost

Open a person under **People** and tick **Sees Cost**. A project manager then sees cost and margin of the projects they manage, and a project director those of all projects. For a team member the mark opens nothing. Only you can set it.

Whoever sees the cost of a project can work out what a person costs, at once where one person alone does a job.

## Closing Time

Once a month is reported, its hours should no longer move.

1. Look at **All Expenses** in the view **Not Approved Yet**. Open expenses are not counted in the next step.
2. Open **Closed Time** and press **Close Time**.
3. Choose the last day to close, yesterday at the latest. The dialog lists the timesheets up to that day that are not approved yet.
4. Press **Close Time**.

Up to that day nobody adds, changes, moves or deletes hours or expenses any more. What waits can still be submitted, approved or rejected.

To correct something, press **Open Time Again** and choose the first day that is to open. Everything from that day on is open until you close time once more.

## Why a Number of Last Month Changed

Hours count when they are approved, and not when they were worked. So last month's cost grows while hours of that month are still being approved, and falls when a timesheet is sent back. After you have closed the month, only approvals can still change it.

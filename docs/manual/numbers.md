# What the Numbers Mean

How HotPSA gets from booked hours to the margin of a project, with an example.

## Cost

The cost of an hour is found in this order, and a project accountant reads on the time entry, under **Cost Comes From**, which it was:

1. **Person**: what the person costs on the day on which the hour was worked, from **Cost of People**.
2. **Usual Cost**: that of the rate card of the job.
3. **None**: neither is known. The hour then has no cost, which is not zero.

It is copied when the hours are booked, and again when their project, job or day changes. Changing a cost later does not change them.

**Labor Cost** of a project is the cost of its approved hours. Hours that are a draft, submitted or rejected are not in it. Nobody types it in.

Hours that are not billable cost too.

**Cost Incomplete** is ticked while submitted or approved hours have no cost. Labor cost and margin of the project are then empty, because a part is not the whole. [For the Project Accountant](project-accountant.md) says how to put it right.

## Margin

| | |
| --- | --- |
| **Gross Margin** | contract value − labor cost |
| **Gross Margin %** | gross margin ÷ contract value |

Presales and internal projects usually have no contract value, so their margin is their cost with a minus, and the percentage stays empty.

## Hours Left, and What They Cost

| | |
| --- | --- |
| **Expected Hours** | the hours that were done when the project manager entered the hours left, and these |
| **Hours Left** | expected hours − approved and submitted hours, at least zero. Without an estimate: budget hours − approved and submitted hours |
| **Amount Left** | hours left × bill rate of the job. Zero when the job or the project is not billable |
| **Cost Left** | hours left × the average cost of the approved hours of this job |

While no hours of a job are approved, its cost left counts with the **Usual Cost** of the rate card, and **Cost Left Is Estimated** is ticked. When a cost is not known, the cost left is empty, and not zero. The same holds when nobody knows how many hours are left.

**Cost Left** stands with **Approved Cost** and **Submitted Cost** on the cost of the job, which you reach from **Project Margins**. Who sees the margin of a project sees these. They are not in the margin yet.

An example: 200 hours at $80 are approved, and the manager enters 300 hours left. 500 hours are expected, and $24,000 of cost are left. After 50 more hours 250 are left, and $20,000.

## An Example

A project from the [demo company](../../README.md#try-it), with a fixed fee of $36,000:

| | Labor cost | Gross margin | |
| --- | --- | --- | --- |
| Before | $38,875 | −$2,875 | −8.0 % |
| A week of 23 hours at $85 is approved | + $1,955 | | |
| After | $40,830 | −$4,830 | −13.4 % |

## What Is Not in It Yet

- **The work still to come.** While a project is running, its margin reads too high. A project on its first day shows nearly 100 %. Do not rely on it before the project ends. What each job still needs stands there already, as **Hours Left** and **Cost Left**. A forecast of the whole project is being built.
- **Expenses.** They are entered and approved, but they count neither in the cost nor in the margin.
- **Time and materials.** The margin is measured against the contract value there too, and not against the hours at their prices. What the approved billable hours are worth stands on the project as **Billable Labor**.

## Price

An hour also gets the **Bill Rate** of its job when it is booked. A new price holds for hours booked from then on. Only **Correct Rate** on the job changes hours that are booked already, for a price that was typed wrongly, and only while they are not submitted.

An hour is billable when the billing type of the project, the job and the entry itself all say so. Changing the billing type, or **Billable** on the job, changes all hours so far. HotPSA asks before it does.

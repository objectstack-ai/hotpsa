# What the Numbers Mean

How HotPSA gets from booked hours to the margin of a project, with an example.

## Cost

Each hour has a cost: the **Usual Cost** of the rate card of its job. It is copied when the hours are booked. Changing the card later does not change them.

**Labor Cost** of a project is the cost of its approved hours. Hours that are a draft, submitted or rejected are not in it. Nobody types it in.

Hours that are not billable cost too.

## Margin

| | |
| --- | --- |
| **Gross Margin** | contract value − labor cost |
| **Gross Margin %** | gross margin ÷ contract value |

Presales and internal projects usually have no contract value, so their margin is their cost with a minus, and the percentage stays empty.

## An Example

A project from the [demo company](../../README.md#run-it), with a fixed fee of $36,000:

| | Labor cost | Gross margin | |
| --- | --- | --- | --- |
| Before | $38,875 | −$2,875 | −8.0 % |
| A week of 23 hours at $85 is approved | + $1,955 | | |
| After | $40,830 | −$4,830 | −13.4 % |

## What Is Not in It Yet

- **The work still to come.** While a project is running, its margin reads too high. A project on its first day shows nearly 100 %. Do not rely on it before the project ends. A forecast is being built.
- **Expenses.** They are entered and approved, but they count neither in the cost nor in the margin.
- **Different costs of people on one job.** Everybody on a job costs the same.
- **Time and materials.** The margin is measured against the contract value there too, and not against the hours at their prices. What the approved billable hours are worth stands on the project as **Billable Labor**.

## Price

An hour also gets the **Bill Rate** of its job when it is booked. A new price holds for hours booked from then on.

An hour is billable when the billing type of the project, the job and the entry itself all say so. Changing the billing type, or **Billable** on the job, changes all hours so far. HotPSA asks before it does.

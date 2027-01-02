---
"hotpsa": minor
---

**A person has a cost of their own, from a day on.** Under *People*, *Cost of People* holds what an hour of somebody costs and the day from which it holds. It holds until the next one of that person begins. Of the positions, a project accountant alone sees, enters, changes, imports and deletes it.

- **When a salary changes on 1 April**, add a row for that person with *Valid From* 1 April. Hours of 31 March keep the cost of before, and hours of 1 April take the new one, whenever they are booked.
- Hours cost what the person costs on the day on which they were worked. Somebody without a cost for that day costs the usual cost of the job, as before. *Cost Comes From* on a time entry says which it was: *Person*, *Usual Cost* or *None*.
- Hours take the cost when they are booked, and again when their project, job or day changes. **Adding, changing or deleting a cost changes no hours that are booked already.** Working them out again comes with a later version, so enter a new cost before hours of its days are booked.
- A person has one cost for a day. A second one is refused, also when two people save it at the same moment.

**Where no cost is known, HotPSA says so.** Hours without a cost have none, which is not 0.00. Then the total cost of their timesheet is empty. Once such hours are submitted, *Project Margins* ticks *Cost Incomplete* for the project, and its labor cost and its margin are empty. Before, the project showed the cost of the other hours as if it were all. To avoid it, give every rate card a usual cost, or every person a cost of their own.

To put it right, first enter the missing cost. Only a project accountant sees which hours say *None*, so they tell the person the days. The timesheet is rejected, or sent back if it is approved already. The person sets a rejected one back to Draft, deletes those hours, enters them again and submits the week. Hours on a day on which time is closed, or on a Closed or Cancelled project, cannot be put right this way.

To find these projects, filter *Project Margins* by *Cost Incomplete*. To find the hours, a project accountant filters *All Time Entries* by *Cost Comes From*.

What to know before you update:

- An administrator without a position sees in *Cost of People* who has a cost and from when, and not what it is. They cannot add one, but they can change the day or delete one. The position Project Accountant opens the cost.
- On a test installation, hours from before this update do not say where their cost comes from, and do not count as hours without a cost. The totals of their timesheets and projects are worked out in another way now. It is simplest to start with an empty database.

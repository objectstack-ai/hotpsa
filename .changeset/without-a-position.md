---
"hotpsa": patch
---

The records of HotPSA show prices, cost and margin only to people who hold a position that opens them. Whoever loses a position loses what it opened the next time they open a record.

**This holds for administrators too.** An administrator sees and enters prices with the position Project Manager, Project Director or Project Accountant, and what people cost with Project Accountant alone. The margin of projects follows the same rule as for everybody else: Project Accountant, or one of the other two positions together with *Sees Cost*. Add rate cards as somebody who holds Project Accountant: without it the form does not show both rates, and a new card cannot be saved. An integration that reads or writes prices or cost needs the same positions.

**Check these after the update:**

- **Permission sets of your own, and those of HotPSA that you adjusted.** One that opens a price or a cost must now also give the matching capability: *See Prices* (`psa.see_price`), or *See What People Cost* (`psa.see_people_cost`) for cost rates and the cost of hours, or *See Cost and Margin of Projects* (`psa.see_project_cost`). Without it those fields stay hidden.
- **Saved views that filter or sort by a price or a cost.** They stop working for an administrator who holds no position that opens that field. Project Accountant opens all of them.

These capabilities are not the mark *Sees Cost* on a person: ticking the mark gives none of them.

---
"hotpsa": minor
---

The cost and the margin of a project now stand in a list of their own, **Project Margins**, and a project accountant decides who sees them.

- To let somebody see them, open the person under *People* and tick *Sees Cost*. A project manager then sees cost and margin of the projects that they manage, and a project director those of every project. Without the tick neither sees any, and on a project where a project manager is only on the team they see none either.
- It holds from the next time they open a record. That is so when *Sees Cost* or *Active* is ticked or cleared, when a project gets another manager, and when somebody gets or loses the position Project Manager or Project Director.
- **Nobody changes *Active* on their own entry**, neither to clear it nor to tick it again, and an administrator does not either. Somebody else who keeps the people does it. Everything else on one's own entry is changed as before.
- Whoever sees the cost of a project can work out what a person costs, at once where one person alone does a job. They do not see it on a rate card, a timesheet or an hour.
- A project accountant still sees cost and margin of every project.
- An administrator without a position reads under *Project Margins* that cost and margin are closed to them, and that the position Project Accountant opens them.

**A project is open to its manager and its team, and to nobody else by having made it.** Once it is handed over, the one before no longer sees it, unless they are on its team or are a project director. Nor does whoever created it for somebody else. A project has no owner any more: who looks after it stands under *Project Manager*.

**A nightly run** goes over the margins at 01:00 UTC and puts right what somebody changed past the app, for example in the database. An administrator can start it at any time with *Run the Nightly Run Now* on the list *Project Margins*; without a position, open the list with *View all records* first. What it did is in Setup, in the run history of *Nightly Run*.

What to know before you update:

- *Labor Cost*, *Gross Margin* and *Gross Margin %* are no longer fields of a project. A view, a report or an integration of yours that reads them there has to read them from *Project Margins* (`psa_project_cost`), where `psa_project` names the project. The fields keep their names.
- A permission set of your own that is to show them needs *See Cost and Margin of Projects* (`psa.see_project_cost`) and the right to view all records of *Project Margins*. *Gross Margin* and *Gross Margin %* also need what shows the contract value: *See Prices* (`psa.see_price`), the right to read projects, and the field *Contract Value* opened. Whoever also holds Project Manager or Project Director needs *Sees Cost* as well.
- A project manager or a project director without an entry under *People* sees no cost. Add them there first.

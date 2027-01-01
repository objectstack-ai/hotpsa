---
"hotpsa": minor
---

A new project has its project manager from the start. Its form asks for the project manager and proposes whoever fills it in, if they hold the position Project Manager. Saving puts that person on the staffing. So the project is among their projects at once, and the team's hours go to them for approval.

- The form of a new project is short: name, kind, customer, project manager, billing type, contract value and the planned dates. Everything else is there when you edit the project. *Planned Revenue* is now called *Contract Value*, and *Lock Time* stands under *Plan*.
- To hand a project over, choose somebody else under *Project Manager* when you edit it. They take the place on the staffing, and the one before is taken off the project. Somebody who should stay on the team has to be added again under *Project Members*. Whoever managed or created the project before no longer sees it, unless they are on its team or see every project.
- The staffing still works as before, and the project follows it. The last project manager cannot be taken off an Active project: add or choose the next one first.
- A project cannot be set to Active, or created as Active, without a project manager.
- A delivery project needs a billing type.
- Several people who are put on one project in the same moment are now all on its team. Before, some of them could be missing and did not see the project.

What to know before you update:

- A project that is Active without a project manager stays so and can still be opened and saved. Its hours go to those who hold the position *Project Director* until you choose one. To find such projects, open *Active Projects* and look for an empty *Project Manager*. The same holds for a delivery project without a billing type.
- A project manager who is put on the staffing this way has no rate card yet. Their hours cost nothing until you give them one: *Staffing*, view *No Rate Card*.
- An integration that creates projects has to send `billing_type` for a delivery project. If it signs in as somebody who holds the position Project Manager and sends no `project_manager`, or an explicit `null`, that person becomes the manager. To leave it open, take the person off the staffing afterwards, while the project is a draft. They no longer see it then; a project director does. If it also adds the project manager to the staffing itself, that second step is now refused, because the person is there already.
- The sample projects of a new installation are drafts, because nobody manages them yet.

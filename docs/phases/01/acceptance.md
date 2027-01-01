# Acceptance of phase 1

Tried on 2027-01-01 by the acceptance seat, which built nothing of it ([#5](https://github.com/objectstack-ai/hotpsa/issues/5)).

**Result: a team books a week, the manager approves it, and the project shows its cost and margin. One fault in the numbers is open:** an amount that ends
in half a cent is sometimes a cent too low ([#47](https://github.com/objectstack-ai/hotpsa/issues/47)). Phase 1 is not released by itself: the first release is
the core of phase 2, which has an acceptance of its own (#31).

## How

`main` at 7ff895c, from a fresh clone: `pnpm install --frozen-lockfile`, `pnpm build`, and the built artifact alone started with `objectstack start` in
production mode on an empty PostgreSQL 16 database. The first account was made on the sign-up page, the others by that administrator, each with one position.
Chromium, at 1440 × 900 and as an iPhone 13.

## The walk

Each line was done in the browser twice, once on the computer and once at phone size, by the position named.

| Position | Did | Result |
|---|---|---|
| Delivery Lead | made a rate card, 71.20 cost and 139.00 price an hour | done; without a seniority the form says what is missing |
| Project Manager | made a customer and a project of 12,000.00, put themselves on it as manager and a consultant with that card | done |
| Team Member | booked 6.5 and 4 hours on two days | one timesheet was made for the week, 10.50 hours |
| Team Member | submitted, recalled, submitted again | Submitted, Draft, Submitted |
| Project Manager | rejected with a reason | Rejected; a rejection without a reason is refused |
| Team Member | read the reason, set the timesheet back to Draft, corrected 4 hours to 5, submitted | done, 11.50 hours. The way back is the menu on the status; no button says so |
| Project Manager | approved from the Inbox | Approved |
| Project Manager, Delivery Lead | opened the project | cost 818.80, billable 1,598.50, margin 11,181.20, 93.2 %: as worked out by hand |
| Team Member | opened the project | no revenue, cost or margin on the page |

## The numbers

Worked out by hand from the description of the fields, before a test was read, and compared over HTTP. Each is a project of its own with a planned revenue of
48,500.75, with the hours submitted by the team member and approved by the project manager.

| Case | Cost by hand | HotPSA | To bill by hand | HotPSA | Margin by hand | HotPSA |
|---|---|---|---|---|---|---|
| 6.25 h at 83.40 / 175.50 an hour | 521.25 | 521.25 | 1,096.88 | 1,096.88 | 47,979.50 | 47,979.50 |
| 7.75 h at 612.00 / 1,180.00 a day | 592.88 | 592.88 | 1,143.13 | 1,143.13 | 47,907.87 | 47,907.87 |
| 1.5 h at 40.15 / 72.30 an hour | **60.23** | **60.22** | 108.45 | 108.45 | **48,440.52** | **48,440.53** |
| 1 h at 301.40 / 640.00 a day | **37.68** | **37.67** | 80.00 | 80.00 | **48,463.07** | **48,463.08** |
| 4.5 h at 83.40 / 175.50, the person is not billable | 375.30 | 375.30 | 0.00 | 0.00 | 48,125.45 | 48,125.45 |
| 2 h at 83.40 / 175.50, the entry is not billable | 166.80 | 166.80 | 0.00 | 0.00 | 48,333.95 | 48,333.95 |
| 3 h without a rate card | 0.00 | 0.00 | 0.00 | 0.00 | 48,500.75 | 48,500.75 |
| 1.25, 2.5 and 8 h at 83.40 / 175.50 on three days | 979.95 | 979.95 | 2,062.13 | 2,062.13 | 47,520.80 | 47,520.80 |

- Before the approval, each project showed a cost of 0.
- After the cost of a card went from 83.40 to 90.00, the approved hours kept their cost and a new hour cost 90.00.
- The entry that is not billable shows the 351.00 it would have cost the customer. The timesheet and the project count it as 0.00, which is what the design of phase 2 wants too (rule 4).

## Refused, as it should be

Tried over HTTP:

| Who | Tried | Answer |
|---|---|---|
| Team Member | approve their own timesheet, through the record and through the request | 409, 403 |
| Team Member | add hours to an approved timesheet | 409, and how to correct them |
| Team Member | book 25 hours, or none, on one entry | 400 |
| Team Member | create a project | 403 |
| Team Member | submit on a project whose time is locked | 409, and what to do |
| Delivery Lead | book on a project they are not staffed on | 403, and whom to ask |
| Team Member on no project | list the projects | none |

A team member gets no cost on an entry and no cost rate on a rate card. They do see bill rates; phase 2 closes those (#11).

## Found

| | Card |
|---|---|
| Half a cent is sometimes rounded down | [#47](https://github.com/objectstack-ai/hotpsa/issues/47) |
| A project can start without a manager: its hours then wait for an administrator, and the person who made it does not see them | [#41](https://github.com/objectstack-ai/hotpsa/issues/41) |
| Everybody lands on a list of projects, and empty pages do not say what to do next | [#42](https://github.com/objectstack-ai/hotpsa/issues/42) |

#41 and #42 were seen on the development server with SQLite at 531b9f8, before this acceptance.

## Not verified

- The Docker image and `docker-compose.yml`, and PostgreSQL 17, which it uses.
- A real phone, and a browser other than Chromium.
- Invitations and notices by mail: no mail server was set up.
- Contacts, attachments, import, and closing, cancelling or deleting a project.
- What several people do at the same moment. The tests in `test/postgres` cover it, and were green on this commit; they were not run again here.
- An upgrade from an earlier version: there is none.

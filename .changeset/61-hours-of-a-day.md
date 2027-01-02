---
"hotpsa": minor
---

Nobody has more than **24 hours on one day**, over all projects together, and nobody books hours **after the Sunday of this week**. Before, several entries of a day could add up to more than 24 hours, and hours of any future day were saved.

- It holds for new hours, and for hours that are changed, moved to another day or restored, also when two windows save at once, and for administrators too. The message names the day and the hours that are booked there already. Who enters hours for somebody else learns only that it is too much.
- An import takes the rows that fit. It refuses each row that takes a person's day above 24 hours, counting the rows before it, and each row for a day after this week. The result of the import says why, row by row.
- The week ends by the time zone of your company. Set *Default timezone* under *Localization* in the settings; without it, midnight in UTC counts.

Hours that are in HotPSA already stay as they are. On a day that has more than 24, or that is after this week, notes can still be written. But whoever changes the hours or the date of an entry there has to bring the day down to 24, or move the hours to this week or an earlier one. Delete what is wrong, or lower it. How far back hours may go is still decided by *Closed Time*.

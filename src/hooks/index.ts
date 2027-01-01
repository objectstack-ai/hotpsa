// Every hook of the app. Each hook file sits beside the object it runs on.
import personHooks from '../objects/person.hook.js';
import projectMemberHooks from '../objects/project_member.hook.js';
import timeEntryTurn from '../objects/time_entry_turn.hook.js';
import timeEntryTimesheet from '../objects/time_entry_timesheet.hook.js';
import timeEntryCosting from '../objects/time_entry_costing.hook.js';
import timesheetHooks from '../objects/timesheet.hook.js';

export const allHooks = [...personHooks, ...projectMemberHooks, timeEntryTurn, timeEntryTimesheet, timeEntryCosting, ...timesheetHooks];

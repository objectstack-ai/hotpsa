// Every hook of the app. Each hook file sits beside the object it runs on.
import projectMemberHooks from '../objects/project_member.hook.js';
import timeEntryHooks from '../objects/time_entry.hook.js';
import timesheetHooks from '../objects/timesheet.hook.js';

export const allHooks = [...projectMemberHooks, ...timeEntryHooks, ...timesheetHooks];

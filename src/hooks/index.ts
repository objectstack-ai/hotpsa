// Every hook of the app. Each hook file sits beside the object it runs on.
import personHooks from '../objects/person.hook.js';
import projectMemberHooks from '../objects/project_member.hook.js';
import projectCostHooks from '../objects/project_cost.hook.js';
import projectOwner from '../objects/project_owner.hook.js';
import projectStaffingHooks from '../objects/project_staffing.hook.js';
import timeEntryTurns from '../objects/time_entry_turn.hook.js';
import timeEntryTimesheet from '../objects/time_entry_timesheet.hook.js';
import timeEntryCosting from '../objects/time_entry_costing.hook.js';
import timesheetHooks from '../objects/timesheet.hook.js';
import timesheetApprover from '../objects/timesheet_approver.hook.js';
import timesheetTurn from '../objects/timesheet_turn.hook.js';
import timesheetSubmit from '../objects/timesheet_submit.hook.js';

export const allHooks = [...personHooks, ...projectMemberHooks, ...projectStaffingHooks, projectOwner, ...projectCostHooks, ...timeEntryTurns, timeEntryTimesheet, timeEntryCosting, ...timesheetHooks, timesheetTurn, timesheetSubmit, timesheetApprover];

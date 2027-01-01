// Every hook of the app. Each hook file sits beside the object it runs on.
import personHooks from '../objects/person.hook.js';
import projectMemberHooks from '../objects/project_member.hook.js';
import projectStaffingHooks from '../objects/project_staffing.hook.js';
import timeEntryTurn from '../objects/time_entry_turn.hook.js';
import timeEntryTimesheet from '../objects/time_entry_timesheet.hook.js';
import timeEntryCosting from '../objects/time_entry_costing.hook.js';
import timesheetHooks from '../objects/timesheet.hook.js';
import timesheetApprover from '../objects/timesheet_approver.hook.js';
import timesheetSubmit from '../objects/timesheet_submit.hook.js';
import personWeekState from '../objects/person_week.hook.js';
import personWeekManagers from '../objects/person_week_managers.hook.js';
import personPeopleWeek from '../objects/person_people_week.hook.js';
import timeEntryWeek from '../objects/time_entry_week.hook.js';
import timesheetWeek from '../objects/timesheet_week.hook.js';

const weekHooks = [personWeekState, ...personWeekManagers, personPeopleWeek, timeEntryWeek, timesheetWeek];

export const allHooks = [...personHooks, ...projectMemberHooks, ...projectStaffingHooks, timeEntryTurn, timeEntryTimesheet, timeEntryCosting, ...timesheetHooks, timesheetSubmit, timesheetApprover, ...weekHooks];

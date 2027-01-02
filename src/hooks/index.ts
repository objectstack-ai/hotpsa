// Every hook of the app. Each hook file sits beside the object it runs on.
import personHooks from '../objects/person.hook.js';
import projectMemberHooks from '../objects/project_member.hook.js';
import projectCostHooks from '../objects/project_cost.hook.js';
import projectJobHooks from '../objects/project_job.hook.js';
import projectJobEstimateHooks from '../objects/project_job_estimate.hook.js';
import projectTermsHooks from '../objects/project_terms.hook.js';
import projectMemberJob from '../objects/project_member_job.hook.js';
import projectOwner from '../objects/project_owner.hook.js';
import projectStaffingHooks from '../objects/project_staffing.hook.js';
import timeEntryTurns from '../objects/time_entry_turn.hook.js';
import timeEntryTimesheet from '../objects/time_entry_timesheet.hook.js';
import timeEntryCosting from '../objects/time_entry_costing.hook.js';
import settingsKeep from '../objects/settings_keep.hook.js';
import closedDayHooks from '../objects/time_entry_closed_day.hook.js';
import hoursOfADayHooks from '../objects/time_entry_hours_of_a_day.hook.js';
import timesheetHooks from '../objects/timesheet.hook.js';
import timesheetApprover from '../objects/timesheet_approver.hook.js';
import timesheetState from '../objects/timesheet_state.hook.js';
import timesheetMove from '../objects/timesheet_move.hook.js';
import timesheetPeriod from '../objects/timesheet_period.hook.js';
import timesheetSendBack from '../objects/timesheet_send_back.hook.js';
import timesheetTurn from '../objects/timesheet_turn.hook.js';
import timesheetSubmit from '../objects/timesheet_submit.hook.js';
import personWeekState from '../objects/person_week.hook.js';
import expenseHooks from '../objects/expense.hook.js';
import personPeopleWeek from '../objects/person_people_week.hook.js';
import timeEntryWeek from '../objects/time_entry_week.hook.js';
import timesheetWeek from '../objects/timesheet_week.hook.js';
import personWeekRows from '../objects/person_week_rows.hook.js';
import projectMemberWeek from '../objects/project_member_week.hook.js';
import timeEntryOnce from '../objects/time_entry_once.hook.js';
import weekRowHooks from '../objects/week_row.hook.js';

const weekHooks = [personWeekState, personWeekRows, personPeopleWeek, ...timeEntryWeek, ...timesheetWeek, projectMemberWeek, ...weekRowHooks];

export const allHooks = [...personHooks, projectMemberJob, ...projectMemberHooks, ...projectTermsHooks, ...projectStaffingHooks, projectOwner, ...projectCostHooks, ...projectJobHooks, ...projectJobEstimateHooks, ...timeEntryTurns, timeEntryTimesheet, timeEntryCosting, ...timeEntryOnce, ...timesheetHooks, timesheetTurn, timesheetSubmit, timesheetApprover, timesheetSendBack, timesheetMove, timesheetState, timesheetPeriod, ...closedDayHooks, ...hoursOfADayHooks, settingsKeep, ...expenseHooks, ...weekHooks];

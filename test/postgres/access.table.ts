import { expectOk } from '../kit/app';
import type { Person } from '../kit/people';

/**
 * Who may see and do what: the table of the design (docs/phases/02/design.md) for each object, as the tests read it. ⛔ Written from the design,
 * never from what the app answers.
 *
 * A card that adds an object adds one entry here; one that adds a field adds its name to one of the groups. `access.test.ts` then tries all of it
 * over HTTP as every position, and `security.test.ts` compares it with `src/security`.
 */
export const POSITIONS = {
  member: { position: 'psa_team_member', set: 'psa_project_member' },
  manager: { position: 'psa_project_manager', set: 'psa_project_manager' },
  lead: { position: 'psa_delivery_lead', set: 'psa_delivery_lead' },
  finance: { position: 'psa_finance', set: 'psa_finance' },
} as const;
export type Position = keyof typeof POSITIONS;

/** Who reads the fields of a group. */
export const READERS = {
  everyone: ['member', 'manager', 'lead', 'finance'],
  /** What the customer pays: nobody on the team. */
  price: ['manager', 'lead', 'finance'],
  /** What is known of a person beside the name. */
  keepers: ['lead', 'finance'],
  /** What people cost and what follows from it, and who sees that. */
  finance: ['finance'],
  /** What a project costs, and its margin: a project manager and a project director only while Finance has marked them. */
  project_cost: ['manager', 'lead', 'finance'],
  /** Who sees cost: of the positions, Finance alone knows. An administrator without a position reads and sets it too. */
  mark: ['finance'],
  /** What somebody paid for a project. Everybody enters it; whose they read is a question of the record. */
  expense: ['member', 'manager', 'lead', 'finance'],
} satisfies Record<string, Position[]>;
export type Group = keyof typeof READERS;

/** What the object itself asks for before it shows a field of the group. So it is closed to whoever holds no position that opens it, administrators too. */
export const ASKED: Partial<Record<Group, string>> = { price: 'psa.see_price', finance: 'psa.see_people_cost', project_cost: 'psa.see_project_cost', expense: 'psa.see_expenses' };

/** Sums over fields that are closed to whoever reads the sum, and for whom that is meant so. */
export const TOTALS_ALONE: Record<string, Position[]> = {
  'psa_project_cost.known_labor_cost': ['manager', 'lead'], 'psa_project_cost.entries_without_cost': ['manager', 'lead'],
  'psa_job_cost.known_approved_cost': ['manager', 'lead'], 'psa_job_cost.approved_without_cost': ['manager', 'lead'],
  'psa_job_cost.known_submitted_cost': ['manager', 'lead'], 'psa_job_cost.submitted_without_cost': ['manager', 'lead'],
};

/** What an action or a whole object asks for, and who holds it. No field asks for one of these. */
export const ACTS: Record<string, Position[]> = { 'psa.close_time': ['finance'], 'psa.fill_in_week': ['member', 'manager', 'lead', 'finance'] };

/** Who takes what they read out as a file. */
export const EXPORTERS: Position[] = ['manager', 'lead', 'finance'];

/**
 * The objects of the platform that every position may use, and how. ⛔ Most others keep what records of the app hold, in columns that no rule on a
 * field of the app closes: a run of a flow has the cost of a timesheet in it. One is added only after reading it over HTTP as a team member.
 */
export const COLLABORATION = {
  sys_attachment: { allowRead: true, allowCreate: true, allowDelete: true },
  sys_comment: { allowRead: true, allowCreate: true, allowEdit: true, allowDelete: true },
  sys_activity: { allowRead: true },
};

/**
 * The history of a record, for whoever reads the record. Of these objects, these positions read its approvals alone; the others read all of it, and so
 * does who holds one of the others too. `only` is what the sets say for that, as in `Rights`.
 */
export const HISTORY: { approvalsAlone: { objects: string[]; positions: Position[] }; only: Record<'approvals' | 'all', NonNullable<Rights['only']>> } = {
  approvalsAlone: { objects: ['psa_time_entry', 'psa_timesheet', 'psa_expense'], positions: ['member', 'manager'] },
  only: {
    approvals: [
      { operation: 'select', using: 'source_object == "sys_approval_request" || !(object_name in ["psa_time_entry","psa_timesheet","psa_expense"])' },
      { operation: 'select', using: 'true', positions: ['platform_admin'] },
    ],
    all: [{ operation: 'select', using: 'true' }],
  },
};

/** What the platform adds to every record. */
export const PLATFORM_FIELDS = [
  'id', 'created_at', 'updated_at', 'created_by', 'updated_by', 'organization_id', 'owner_id', 'owning_company_id', 'queue',
];

/**
 * Whose records. `none`: the object is closed. `own`: those of the person. `project`: also those of the others on a project on which they are, or
 * which they manage.
 */
export type Reach = 'none' | 'own' | 'project' | 'all';
export interface Rights {
  read: Reach;
  create?: true;
  edit?: Reach;
  delete?: true;
  /** What `src/security` says beside that, where the records that the object shares are not enough. */
  also?: { allowTransfer?: true; viewAllRecords?: boolean; modifyAllRecords?: true; readScope?: string; writeScope?: string };
  /**
   * Policies of the set. They leave fewer records than `also` opens, and those of one set narrow the other sets of the same person. So a set that
   * opens everything says `true`. `positions`: for whom it is.
   */
  only?: { operation: string; using: string; positions?: string[] }[];
}

/** Somebody who works on a project that somebody manages. */
export interface Place {
  project: string;
  manager: Person;
  person: Person;
  finance: Person;
  /** The id that a query of the database finds. */
  id(sql: string): Promise<string>;
  /** Somebody who is on no project and not among the people yet. */
  newcomer(): Promise<Person>;
}

export interface ObjectAccess {
  /** Every field of the object, under who reads it. */
  fields: Partial<Record<Group, string[]>>;
  rights: Record<Position, Rights>;
  /** A record of this place, made here unless it is there already. What belongs to a whole project is the same one for everybody on it. */
  record(place: Place): Promise<string>;
  /** What somebody would save who makes another one. */
  values(place: Place): Promise<Record<string, unknown>>;
  /** A change that is harmless. */
  change: Record<string, unknown>;
  /** A copy of other records, which keep the history. Nobody but the person reads it, administrators included. */
  ofOnePerson?: true;
}

/** Weeks for hours: nobody books them after the current one. */
const MONDAYS = Array.from({ length: 52 }, (_, week) => new Date(Date.UTC(2024, 0, 1 + 7 * week)).toISOString().slice(0, 10));
/** Weeks that are over, for what can only be said of those. */
const PAST_MONDAYS = Array.from({ length: 52 }, (_, week) => new Date(Date.UTC(2025, 0, 6 + 7 * week)).toISOString().slice(0, 10));
const sunday = (monday: string) => new Date(Date.parse(monday) + 6 * 86_400_000).toISOString().slice(0, 10);

/** The app makes and deletes them, and each is read by its person alone. */
const THEIR_OWN_ROWS: Rights = { read: 'own', edit: 'own', only: [{ operation: 'all', using: 'owner_id == current_user.id' }] };

export const ACCESS: Record<string, ObjectAccess> = {
  psa_customer: {
    fields: { everyone: ['name', 'status', 'industry', 'website', 'billing_address', 'notes'] },
    rights: {
      member: { read: 'all' },
      manager: { read: 'all', create: true, edit: 'project' },
      lead: { read: 'all', create: true, edit: 'all', delete: true, also: { viewAllRecords: true, modifyAllRecords: true } },
      finance: { read: 'all' },
    },
    record: ({ id, project }) => id(`select psa_customer as id from psa_project where id = '${project}'`),
    values: async () => ({ name: 'Another customer' }),
    change: { notes: 'Changed' },
  },

  psa_contact: {
    fields: { everyone: ['name', 'psa_customer', 'job_title', 'email', 'phone'] },
    rights: {
      member: { read: 'all' },
      manager: { read: 'all', create: true, edit: 'project', delete: true },
      lead: { read: 'all', create: true, edit: 'all', delete: true },
      finance: { read: 'all' },
    },
    record: async ({ id, project, manager }) => {
      const customer = await id(`select psa_customer as id from psa_project where id = '${project}'`);
      return (await manager.user.create('psa_contact', { name: 'Somebody there', psa_customer: customer })).id;
    },
    values: async ({ id, project }) => ({ name: 'Somebody else', psa_customer: await id(`select psa_customer as id from psa_project where id = '${project}'`) }),
    change: { job_title: 'Changed' },
  },

  psa_person: {
    fields: { everyone: ['name', 'usual_job'], keepers: ['user', 'weekly_hours', 'active'], mark: ['sees_cost'] },
    rights: {
      member: { read: 'all' },
      manager: { read: 'all' },
      lead: { read: 'all', create: true, edit: 'all' },
      finance: { read: 'all', create: true, edit: 'all' },
    },
    record: async ({ id, person, finance }) => {
      const one = await id(`select id from psa_person where "user" = '${person.id}'`); // there since they were put on a job
      expectOk(await finance.user.call('PATCH', `/data/psa_person/${one}`, { sees_cost: true }), 'mark');
      return one;
    },
    values: async ({ newcomer }) => ({ user: (await newcomer()).id }),
    change: { weekly_hours: 32 },
  },

  // Of the positions, for Finance alone: the others do not even find out who has a cost of their own.
  psa_person_cost: {
    fields: { everyone: ['person', 'valid_from'], finance: ['cost_rate'] },
    rights: {
      member: { read: 'none' },
      manager: { read: 'none' },
      lead: { read: 'none' },
      finance: { read: 'all', create: true, edit: 'all', delete: true },
    },
    record: async ({ id, person, finance }) => {
      const one = await id(`select id from psa_person where "user" = '${person.id}'`);
      return (await finance.user.create('psa_person_cost', { person: one, valid_from: '2026-06-01', cost_rate: 61 })).id;
    },
    values: async ({ id, person }) => ({ person: await id(`select id from psa_person where "user" = '${person.id}'`), valid_from: MONDAYS.shift(), cost_rate: 62 }),
    change: { cost_rate: 63 },
  },

  psa_project: {
    fields: {
      everyone: [
        'project_number', 'name', 'kind', 'billing_type', 'status', 'description', 'psa_customer', 'source_project', 'planned_start', 'planned_end',
        'actual_start', 'actual_end', 'time_entry_locked', 'project_manager', 'team_members',
        'confirmed_on',
      ],
      price: ['planned_revenue', 'original_contract_value', 'billing_cap', 'original_billing_cap', 'jobs_approved_amount', 'billable_labor_amount'],
    },
    rights: {
      member: { read: 'project' },
      manager: { read: 'project', create: true, edit: 'project' },
      lead: { read: 'all', create: true, edit: 'all' },
      finance: { read: 'all' },
    },
    record: async ({ project }) => project,
    values: async () => ({ name: 'Another project', kind: 'internal' }),
    change: { description: 'Changed' },
  },

  psa_project_cost: {
    fields: {
      everyone: ['name', 'psa_project', 'project_manager'],
      project_cost: ['actual_labor_cost', 'known_labor_cost', 'entries_without_cost', 'cost_incomplete', 'gross_margin', 'gross_margin_percent'],
    },
    // Of people who are marked with *Sees Cost*. What becomes of the others is in `project-cost.test.ts`. Asked anew on each read: that the person
    // is among the people, active and marked, and for a project manager that they manage the project now.
    rights: {
      member: { read: 'none' },
      manager: {
        read: 'project',
        only: [{ operation: 'select', using: 'project_manager == current_user.id && organization_id in current_user.psa_cost_readers' }],
      },
      lead: {
        read: 'all', also: { viewAllRecords: false, readScope: 'own' },
        only: [{ operation: 'select', using: 'organization_id in current_user.psa_cost_readers' }],
      },
      finance: { read: 'all', only: [{ operation: 'select', using: '1 == 1' }] },
    },
    record: ({ id, project }) => id(`select id from psa_project_cost where psa_project = '${project}'`),
    values: async ({ project }) => ({ psa_project: project }),
    change: { name: 'Changed' },
  },

  psa_job_cost: {
    fields: {
      everyone: ['name', 'project_cost', 'psa_project_job'],
      project_cost: [
        'known_approved_cost', 'approved_without_cost', 'approved_cost', 'known_submitted_cost', 'submitted_without_cost', 'submitted_cost', 'cost_left',
        'cost_left_estimated',
      ],
      finance: ['budget_cost_rate'],
    },
    // It is read by whoever reads the cost of the project, and the policies for that stand there.
    rights: {
      member: { read: 'none' },
      manager: { read: 'project' },
      lead: { read: 'all' },
      finance: { read: 'all', edit: 'all' },
    },
    record: ({ id, project }) => id(`select c.id from psa_job_cost c join psa_project_job j on j.id = c.psa_project_job where j.psa_project = '${project}' and j.name like '% job'`),
    values: async ({ id, project }) => ({
      project_cost: await id(`select id from psa_project_cost where psa_project = '${project}'`),
      psa_project_job: await id(`select id from psa_project_job where psa_project = '${project}' and name like '% job'`),
    }),
    change: { budget_cost_rate: 55 },
  },

  psa_project_job: {
    fields: { everyone: ['psa_project', 'rate_card', 'name', 'is_billable', 'active', 'budget_hours', 'original_budget_hours', 'approved_hours', 'submitted_hours', 'not_submitted_hours', 'hours_left', 'estimate_mark', 'expected_hours', 'estimated_on', 'estimated_done_hours', 'estimate_checked_on', 'project_manager'], price: ['amount_left', 'bill_rate', 'approved_at_price', 'approved_when_billable', 'approved_amount', 'submitted_at_price', 'submitted_amount'] },
    rights: {
      member: { read: 'project' },
      manager: { read: 'project', create: true, edit: 'project', delete: true },
      lead: { read: 'all', create: true, edit: 'all', delete: true },
      finance: { read: 'all' },
    },
    record: ({ id, project }) => id(`select id from psa_project_job where psa_project = '${project}' and name like '% job'`),
    values: async ({ id, project }) => ({
      psa_project: project, name: 'Another one', rate_card: await id(`select rate_card as id from psa_project_job where psa_project = '${project}' and name like '% job'`),
    }),
    change: { budget_hours: 100 },
  },

  psa_project_member: {
    fields: {
      everyone: ['psa_project', 'person', 'person_name', 'responsibility', 'psa_project_job', 'allocation_percent', 'start_date', 'end_date'],
    },
    rights: {
      member: { read: 'project' },
      manager: { read: 'project', create: true, edit: 'project', delete: true },
      lead: { read: 'all', create: true, edit: 'all', delete: true },
      finance: { read: 'all' },
    },
    record: ({ id, project, person }) => id(`select id from psa_project_member where psa_project = '${project}' and person = '${person.id}'`),
    values: async ({ project, newcomer }) => ({ psa_project: project, person: (await newcomer()).id, responsibility: 'consultant' }),
    change: { allocation_percent: 50 },
  },

  psa_rate_card: {
    fields: {
      everyone: ['name', 'active'],
      price: ['bill_rate'],
      finance: ['cost_rate'],
    },
    rights: {
      member: { read: 'all' },
      manager: { read: 'all' },
      lead: { read: 'all', edit: 'all', also: { writeScope: 'org' } },
      finance: { read: 'all', create: true, edit: 'all', delete: true, also: { viewAllRecords: true, modifyAllRecords: true } },
    },
    record: ({ id, project }) => id(`select distinct rate_card as id from psa_project_job where psa_project = '${project}' and name like '% job'`),
    values: async () => ({ name: 'Another card', bill_rate: 100, cost_rate: 50 }),
    change: { active: false },
  },

  // Written by Correct Rate alone. People write prices into the reason, so it is closed like one.
  psa_rate_change: {
    fields: {
      everyone: ['psa_project', 'psa_project_job', 'name', 'from_day', 'changed_by', 'entries', 'hours'],
      price: ['rate_before', 'rate_after', 'reason'],
    },
    rights: {
      member: { read: 'none' },
      manager: { read: 'project' },
      lead: { read: 'all' },
      finance: { read: 'all' },
    },
    record: async ({ id, project, manager }) => {
      // On a job of its own, which no hour is booked on. One for each project.
      const [there] = (await manager.user.call('GET', `/data/psa_rate_change?filter=${encodeURIComponent(JSON.stringify({ psa_project: project }))}`)).data.records;
      if (there) return there.id;
      const spare = await manager.user.create('psa_project_job', { psa_project: project, name: 'Typed wrongly', bill_rate: 15, rate_card: await id(`select rate_card as id from psa_project_job where psa_project = '${project}' and name like '% job'`) });
      expectOk(await manager.user.action('psa_project_job', 'correct_rate', { rate_before: 15, rate_after: 150, reason: '15 was typed for 150', hours: 0 }, spare.id), 'correct a rate');
      return id(`select id from psa_rate_change where psa_project = '${project}'`);
    },
    values: async ({ project }) => ({ psa_project: project, rate_before: 1, rate_after: 2, reason: 'Made up' }),
    change: { hours: 99 },
  },

  // One row, which comes with the app. Its day is read-only for everybody: who may close time is in `closed-time.test.ts`.
  psa_settings: {
    fields: { everyone: ['name', 'closed_through', 'estimate_old_after'] },
    rights: {
      member: { read: 'all' },
      manager: { read: 'all' },
      lead: { read: 'all' },
      finance: { read: 'all', edit: 'all' },
    },
    record: ({ id }) => id('select id from psa_settings'),
    values: async () => ({ name: 'Another row' }),
    change: { estimate_old_after: 21 },
  },

  psa_timesheet: {
    fields: {
      everyone: ['name', 'psa_project', 'period_start', 'period_end', 'status', 'approver', 'entered_by', 'sent_back_reason', 'total_hours', 'not_billable_hours', 'notes'],
      price: ['total_bill_amount'],
      finance: ['total_cost', 'known_cost', 'entries_without_cost', 'project_cost'],
    },
    rights: {
      member: { read: 'own', create: true, edit: 'own', delete: true },
      // What is submitted or approved on the projects that they manage now. A change of manager is in `manager-change.test.ts`.
      manager: {
        read: 'project', create: true, edit: 'own', delete: true,
        also: { readScope: 'org' },
        only: [
          { operation: 'select', using: 'owner_id == current_user.id' },
          { operation: 'select', using: 'psa_project in current_user.psa_managed_project_ids && status in ["submitted", "approved"]' },
          { operation: 'select', using: 'psa_project in current_user.psa_managed_project_ids && status == "rejected" && approver == current_user.id' },
          { operation: 'select', using: 'true', positions: ['platform_admin'] },
        ],
      },
      lead: { read: 'all', create: true, edit: 'own', delete: true, only: [{ operation: 'select', using: 'true' }] },
      finance: { read: 'all', create: true, edit: 'own', delete: true, only: [{ operation: 'select', using: 'true' }] },
    },
    // Submitted, because that is when a project manager is asked for it.
    record: async ({ id, project, person }) => {
      await person.user.create('psa_time_entry', { psa_project: project, entry_date: '2026-03-04', hours: 8 });
      const sheet = await id(`select id from psa_timesheet where psa_project = '${project}' and owner_id = '${person.id}'`);
      await person.user.call('PATCH', `/data/psa_timesheet/${sheet}`, { status: 'submitted' });
      return sheet;
    },
    values: async ({ project }) => {
      const monday = MONDAYS.shift()!;
      return { psa_project: project, period_start: monday, period_end: sunday(monday) };
    },
    change: { notes: 'Changed' },
  },

  psa_time_entry: {
    fields: {
      everyone: ['psa_project', 'psa_project_job', 'entry_date', 'psa_timesheet', 'hours', 'not_billable', 'is_billable', 'timesheet_status', 'notes', 'once_key'],
      price: ['bill_rate', 'bill_amount'],
      finance: ['cost_rate', 'cost_amount', 'cost_source', 'job_cost'],
    },
    rights: {
      member: { read: 'own', create: true, edit: 'own', delete: true },
      manager: { read: 'project', create: true, edit: 'own', delete: true },
      lead: { read: 'all', create: true, edit: 'own', delete: true },
      finance: { read: 'all', create: true, edit: 'own', delete: true },
    },
    record: ({ id, project, person }) => id(`select id from psa_time_entry where psa_project = '${project}' and owner_id = '${person.id}'`),
    values: async ({ project }) => ({ psa_project: project, entry_date: MONDAYS.shift(), hours: 1 }),
    change: { notes: 'Changed' },
  },

  psa_person_week: {
    fields: {
      everyone: [
        'name', 'person', 'week_start', 'not_submitted', 'all_submitted', 'nothing_to_book', 'nothing_set_by', 'missing_in_people', 'checked_at',
        'reminded_at',
      ],
    },
    rights: {
      member: { read: 'own', create: true, edit: 'own' },
      manager: {
        read: 'project', create: true, edit: 'project',
        also: { readScope: 'org', writeScope: 'org' },
        only: [
          { operation: 'all', using: 'person == current_user.id' },
          { operation: 'all', using: 'person in current_user.psa_my_team_ids' },
          { operation: 'all', using: 'true', positions: ['platform_admin'] },
        ],
      },
      lead: { read: 'all', create: true, edit: 'all', also: { writeScope: 'org' }, only: [{ operation: 'all', using: 'true' }] },
      // Reads those of the others. Their own week is theirs, as it is everybody's.
      finance: { read: 'all', create: true, edit: 'own', only: [{ operation: 'select', using: 'true' }] },
    },
    record: async ({ person }) => (await person.user.create('psa_person_week', { person: person.id, week_start: '2026-02-02', nothing_to_book: true })).id,
    // Of whoever saves it: nobody is named.
    values: async () => ({ week_start: PAST_MONDAYS.shift(), nothing_to_book: true }),
    change: { nothing_to_book: false },
  },

  psa_week_row: {
    ofOnePerson: true,
    fields: {
      everyone: [
        'name', 'psa_person_week', 'week_start', 'psa_project', 'psa_project_job', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
        'total', 'status', 'reason',
      ],
    },
    rights: { member: THEIR_OWN_ROWS, manager: THEIR_OWN_ROWS, lead: THEIR_OWN_ROWS, finance: THEIR_OWN_ROWS },
    record: ({ id, project, person }) => id(`select id from psa_week_row where psa_project = '${project}' and owner_id = '${person.id}' order by week_start limit 1`),
    values: async ({ project }) => ({ psa_project: project }),
    change: { monday: '0,5' },
  },

  psa_expense: {
    fields: {
      everyone: ['name', 'psa_project', 'expense_date', 'is_rebilled', 'status', 'approver', 'sent_back_reason'],
      expense: ['amount'],
    },
    rights: {
      member: { read: 'own', create: true, edit: 'own', delete: true },
      // What is submitted or approved on the projects that they manage now. The others are in `expense.test.ts`.
      manager: {
        read: 'project', create: true, edit: 'own', delete: true,
        also: { readScope: 'org' },
        only: [
          { operation: 'select', using: 'owner_id == current_user.id' },
          { operation: 'select', using: 'psa_project in current_user.psa_managed_project_ids && status in ["submitted", "approved"]' },
          { operation: 'select', using: 'true', positions: ['platform_admin'] },
        ],
      },
      lead: { read: 'all', create: true, edit: 'own', delete: true, only: [{ operation: 'select', using: 'true' }] },
      finance: { read: 'all', create: true, edit: 'own', delete: true, only: [{ operation: 'select', using: 'true' }] },
    },
    record: async ({ project, person }) =>
      (await person.user.create('psa_expense', { name: 'Train there', psa_project: project, expense_date: '2026-03-04', amount: 84.5, status: 'submitted' })).id,
    values: async ({ project }) => ({ name: 'Train back', psa_project: project, expense_date: '2026-03-05', amount: 84.5 }),
    change: { name: 'Changed' },
  },
};

const fieldsOf = (object: string, reads: (group: Group) => boolean) =>
  Object.entries(ACCESS[object].fields).flatMap(([group, names]) => (reads(group as Group) ? names : []));

/** The fields of an object that a position reads, without those of the platform. Without a position: of a record that reaches somebody all the same. */
export const fieldsFor = (object: string, positions: Position[]) =>
  fieldsOf(object, (group) => group === 'everyone' || READERS[group].some((one) => positions.includes(one)));

/** The fields of an object that an administrator reads, who may hold positions too, but not Finance. */
export const fieldsForAdministrator = (object: string, held: Position[] = []) =>
  fieldsOf(object, (group) => !(group in ASKED) || READERS[group].some((one) => held.includes(one)));

/** Every field that the table names for an object. */
export const allFields = (object: string) => Object.values(ACCESS[object].fields).flat();

/** What to do about a field that nobody thought of. It is the message of every test that meets one. */
export const unknownField = (object: string, field: string) =>
  `${object}.${field} is not in the table of who may see what. Look up who may see it in docs/phases/02/design.md, and put it into one group of ` +
  `\`fields\` of ${object} in test/postgres/access.table.ts. When that is not \`everyone\`, close it by name in src/security/permission-sets.ts too, and a price or a cost also on the object, with \`requiredPermissions\`.`;

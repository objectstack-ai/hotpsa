// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api.js';

/**
 * What the week of a person says, worked out in this one place each time the row is saved. Whoever changes something that it
 * depends on saves the row again: `time_entry_week.hook.ts`, `timesheet_week.hook.ts`, `person_people_week.hook.ts` and
 * `check_week.ts`. As the system, since a project manager may not read the drafts of others, which decide it.
 *
 * ⛔ The user row of the person is the turn of all these, and it comes last: after staffing rows, timesheets, projects
 * and the settings, in the order that a booking takes them. Of several people all are held in one call. So hours booked in the same moment as
 * *Nothing to Book* come before it or after it, also while the week has no row yet. Under it alone the rows of My Week are worked out (`week_rows.ts`).
 */
const personWeekState: Hook = {
  name: 'person_week_state',
  object: 'psa_person_week',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 100,
  runAs: 'system',
  refusals: {
    FORBIDDEN: {
      message: 'Only the person, the manager of an active project that they are on, or a project director says that there was nothing to book.',
      status: 403,
    },
    VALIDATION_FAILED: {
      message: 'The person and the week cannot be changed. Create another one instead.',
      status: 400,
      reasons: {
        nothing_chosen: { message: 'Tick Nothing to Book. Every other week comes here by itself.' },
        no_week: { message: 'Choose the week.' },
        has_hours: { message: 'There are hours in this week, so there was something to book. Delete them first if they are wrong.' },
        too_far: { message: 'This can be said for past weeks, this week and the next one.' },
      },
    },
    DUPLICATE_VALUE: { message: 'This week is there already. Open it, and choose Nothing to Book there.', status: 409 },
  },
  description: 'Work out whether everything was submitted, and refuse Nothing to Book while the week has hours.',
  handler: async (ctx: HookContext) => {
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const api = ctx.api as HookApi | undefined;
    const input = ctx.input as Record<string, unknown> | undefined;
    if (!api || !input) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const inserting = ctx.event === 'beforeInsert';
    const byPerson = Boolean(ctx.user?.id) && !ctx.session?.isSystem;

    const DAY = 86_400_000;
    const date = (value: unknown): string => (typeof value === 'string' ? value.slice(0, 10) : value instanceof Date ? value.toISOString().slice(0, 10) : '');
    const plus = (from: string, days: number): string => new Date(Date.parse(`${from}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
    const mondayOf = (one: string): string => plus(one, -((new Date(`${one}T00:00:00Z`).getUTCDay() + 6) % 7));
    const fail = (code: string, reason?: string): Error => Object.assign(new Error(), reason ? { code, reason } : { code });

    const person = inserting ? refId(input.person) || (ctx.user?.id ?? '') : refId(previous.person);
    const given = inserting ? date(input.week_start) : date(previous.week_start);
    if (!given || !Number.isFinite(Date.parse(`${given}T00:00:00Z`))) throw fail('VALIDATION_FAILED', 'no_week');
    const monday = mondayOf(given);
    const sunday = plus(monday, 6);
    if (!inserting && (('person' in input && refId(input.person) !== person) || ('week_start' in input && date(input.week_start) !== given)
      || (byPerson && 'owner_id' in input && refId(input.owner_id) !== person))) {
      throw fail('VALIDATION_FAILED');
    }

    const [user] = await api.object('sys_user').find({ where: { id: person }, fields: ['id', 'name'], lockRows: true });
    // First of all: whoever may not, must not learn whether the week is there.
    const FOR_ALL = ['psa_delivery_lead', 'platform_admin'];
    if (byPerson && ctx.user?.id !== person && !((ctx.session?.positions ?? []) as string[]).some((one) => FOR_ALL.includes(one))) {
      const staffed = await api.object('psa_project_member').find({ where: { person }, fields: ['id', 'psa_project'] });
      const [managed] = staffed.length === 0 ? [] : await api.object('psa_project').find({
        where: { id: { $in: staffed.map((one) => refId(one.psa_project)) }, status: 'active', project_manager: ctx.user?.id },
        fields: ['id'],
        top: 1,
      });
      if (!managed) throw fail('FORBIDDEN');
    }
    if (byPerson && inserting && input.nothing_to_book !== true) throw fail('VALIDATION_FAILED', 'nothing_chosen');
    // While this waited for its turn, the row may have been made, or changed.
    const [row] = await api.object('psa_person_week').find({
      where: { person, week_start: monday },
      fields: ['id', 'nothing_to_book', 'nothing_set_by', 'checked_at', 'reminded_at'],
    });
    if (inserting && row) throw fail('DUPLICATE_VALUE');
    const before = row ?? {};

    // Ordinary hours are above zero. A correction takes hours away: it says nothing about this week.
    const sheets = await api.object('psa_timesheet').find({
      where: { owner_id: person, period_start: { $lte: sunday }, period_end: { $gte: monday } },
      fields: ['id', 'status'],
    });
    const entries = sheets.length === 0 ? [] : await api.object('psa_time_entry').find({
      where: { psa_timesheet: { $in: sheets.map((one) => String(one.id)) }, entry_date: { $gte: monday, $lte: sunday }, hours: { $gt: 0 } },
      fields: ['id', 'psa_timesheet'],
    });
    const done = sheets.filter((one) => one.status === 'submitted' || one.status === 'approved').map((one) => String(one.id));
    const submitted = entries.length > 0 && entries.every((one) => done.includes(refId(one.psa_timesheet)));

    const had = before.nothing_to_book === true;
    let nothing = byPerson && 'nothing_to_book' in input ? input.nothing_to_book === true : had;
    if (byPerson && nothing && !had) {
      if (entries.length > 0) throw fail('VALIDATION_FAILED', 'has_hours');
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: (ctx as { timezone?: string }).timezone ?? 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      if (monday > plus(mondayOf(today), 7)) throw fail('VALIDATION_FAILED', 'too_far');
    }
    if (entries.length > 0) nothing = false;

    const [known] = await api.object('psa_person').find({ where: { user: person }, fields: ['id', 'active'], top: 1 });
    const checked = byPerson || !input.checked_at ? before.checked_at ?? null : input.checked_at;
    const missing = Boolean(checked) && !submitted && !nothing && known?.active !== false;
    input.person = person;
    input.week_start = monday;
    // The week belongs to the person, also when somebody else says it for them.
    if (inserting) input.owner_id = person;
    input.name = typeof user?.name === 'string' ? user.name.trim().slice(0, 255) : null;
    input.all_submitted = submitted;
    input.nothing_to_book = nothing;
    input.nothing_set_by = !nothing ? null : had ? refId(before.nothing_set_by) || null : ctx.user?.id ?? null;
    input.missing_in_people = !known;
    input.checked_at = checked;
    input.not_submitted = missing;
    // Asked for now and missing: `timesheet_reminder.flow.ts` tells the person, once.
    input.reminded_at = before.reminded_at ?? (missing && !before.checked_at ? checked : null);
  },
};

export default personWeekState;

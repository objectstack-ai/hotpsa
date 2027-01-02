// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { devices, expect, test, type Page } from '@playwright/test';
import { expectOk, startApp, type RunningApp } from '../kit/app';
import { inPeople, people, staffedProject, type Person } from '../kit/people';
import { openAs } from './sign-in';

/** My Week as its person walks it (*Screens* in docs/phases/02/design.md). What its rows and its submission do to the data is in `test/postgres`. */
type Row = Record<string, any>;
const LONG = 'Customer portal relaunch with single sign-on and the archive of ten years';
const NAMES = ['Atlas', 'Beacon', LONG, 'Delta', 'Echo'];
const SHEET = '[data-testid=line-items]';

let app: RunningApp;
let manager: Person;
let projects: Row[];
let team: Person[];
test.beforeAll(async () => {
  test.setTimeout(240_000);
  // Nothing runs by a schedule: the week is there because it is opened.
  app = await startApp('objectstack.config.ts', { settings: { OS_AUTOMATION_SCHEDULED_WORK_ENABLED: 'false' } });
  [manager] = await people(app, 1, 'psa_project_manager');
  team = await people(app, 7, 'psa_team_member');
  await inPeople(app, team[0], { weekly_hours: 32 });
  projects = [];
  for (const name of NAMES) projects.push(await staffedProject(app, manager, team.slice(0, 6), name));
  // The reason of a rejection and the closed days below need the weeks to be there.
  await inPeople(app, team[6]);
});
test.afterAll(() => app?.stop());

const query = (sql: string) => app.database.query<Row>(sql);
const entriesOf = ({ id }: Person) => query(`select p.name, e.hours::float, e.notes, e.entry_date::date::text as day from psa_time_entry e join psa_project p on p.id = e.psa_project where e.owner_id = '${id}' order by p.name, e.entry_date`);
const statesOf = async ({ id }: Person) => Object.fromEntries((await query(`select p.name, t.status from psa_timesheet t join psa_project p on p.id = t.psa_project where t.owner_id = '${id}' order by p.name`)).map((one) => [one.name, one.status]));
const named = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).or(page.getByRole('link', { name, exact: true })).filter({ visible: true }).first();
const hours = (page: Page) => page.locator(SHEET).filter({ visible: true }).first();
const notes = (page: Page) => page.locator(SHEET).filter({ visible: true }).nth(1);
/** A day of a row, both counted from 0. ⛔ The name is text and no cell, and takes the number 0. */
const cell = (page: Page, row: number, day: number) => hours(page).locator(`[data-cell="${row}-${day + 1}"]`);
const saveOf = (page: Page, which: 'Hours' | 'Notes') => page.getByRole('button', { name: 'Save', exact: true }).filter({ visible: true }).nth(which === 'Hours' ? 0 : 1);
const openWeek = async (page: Page, person: Person) => {
  await openAs(page, app, person.user, 'psa_person_week');
  await named(page, 'My Week').click();
  await expect(page).toHaveURL(/psa_person_week\/record\//);
};
/** Saves the hours and waits until they are stored: the button is off again, and nothing is said against them. */
const stored = async (page: Page) => {
  await saveOf(page, 'Hours').click();
  await expect(page.getByRole('button', { name: 'Submit Week' }).first()).toBeEnabled();
  await expect(saveOf(page, 'Hours')).toBeDisabled();
};

test('five rows are filled in with the keyboard alone, and stored by one Save', async ({ page }) => {
  const [anna] = team;
  await openWeek(page, anna);
  await expect(cell(page, 4, 0)).toBeVisible();
  const from = Date.now();
  await cell(page, 0, 0).focus();
  const typed = ['7:30', '1,5', '2', '0.25', '1:45'];
  for (const [row, text] of typed.entries()) {
    await expect(cell(page, row, 0)).toBeFocused();
    await page.keyboard.type(text);
    if (row < 4) await page.keyboard.press('Enter');
  }
  for (const text of ['1.5', '3']) {
    await page.keyboard.press('Tab');
    await page.keyboard.type(text);
  }
  await saveOf(page, 'Hours').focus();
  await page.keyboard.press('Enter');
  await expect(saveOf(page, 'Hours')).toBeDisabled();
  await expect(hours(page).locator('tfoot')).toContainText('17.50');
  const took = Date.now() - from;
  console.log(`five rows on a computer: ${took} ms`);
  expect(took).toBeLessThan(60_000);
  expect((await entriesOf(anna)).map((one) => [one.name, one.hours])).toEqual([['Atlas', 7.5], ['Beacon', 1.5], [LONG, 2], ['Delta', 0.25], ['Echo', 1.75], ['Echo', 1.5], ['Echo', 3]]);
  expect(Object.keys(await statesOf(anna))).toHaveLength(5);

  // Above the rows stand the hours that are agreed. They stop nobody.
  const agreed = page.getByText('Hours a Week', { exact: true });
  await expect(page.getByText('32', { exact: true })).toBeVisible();
  expect((await agreed.boundingBox())!.y).toBeLessThan((await hours(page).boundingBox())!.y);
  // A long name is there to read, whole.
  const name = hours(page).getByText(`${LONG} · ${LONG} job`);
  expect(await name.evaluate((one) => one.scrollWidth <= one.clientWidth && one.scrollHeight <= one.clientHeight + 1)).toBe(true);
  // Nobody adds a row, or takes one away.
  await expect(page.getByRole('button', { name: /add line/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /remove row/i }).and(page.locator(':enabled'))).toHaveCount(0);
});

test('notes and hours have a Save each, and neither loses what is typed in the other', async ({ page }) => {
  const bea = team[1];
  await openWeek(page, bea);
  await cell(page, 0, 0).fill('4');
  await cell(page, 1, 1).fill('5');
  await stored(page);
  await page.reload();
  await expect(page.getByText('What you did. The customer may read this on the list of billed hours.')).toBeVisible();
  const [first, second] = [notes(page).locator('[data-cell="0-3"]'), notes(page).locator('[data-cell="1-3"]')];
  await first.fill('Workshop with the editors');
  await cell(page, 2, 2).fill('6');
  await saveOf(page, 'Hours').click();
  await expect(hours(page).locator('tfoot')).toContainText('15.00');
  await expect(first).toHaveValue('Workshop with the editors');
  await cell(page, 3, 2).fill('1');
  await saveOf(page, 'Notes').click();
  await expect(saveOf(page, 'Notes')).toBeDisabled();
  await expect(cell(page, 3, 2)).toHaveValue('1');
  expect((await entriesOf(bea)).map((one) => [one.name, one.hours, one.notes])).toEqual([['Atlas', 4, 'Workshop with the editors'], ['Beacon', 5, null], [LONG, 6, null]]);
  await expect(second).toBeVisible();
});

test('Submit Week waits for Save, names what was refused, and submits the rest; what came back is put right here', async ({ page }) => {
  const cem = team[2];
  await openWeek(page, cem);
  const submit = page.getByRole('button', { name: 'Submit Week', exact: true }).first();
  await cell(page, 0, 0).fill('4');
  await cell(page, 1, 0).fill('2');
  await expect(submit).toBeDisabled();
  // Whoever leaves is asked first, and who stays finds what they typed.
  const asked = page.waitForEvent('dialog');
  const left = page.getByRole('link', { name: 'My Timesheets' }).first().click();
  const question = await asked;
  expect(question.message()).toBe('You have unsaved changes. Are you sure you want to leave?');
  await question.dismiss();
  await left;
  await expect(cell(page, 0, 0)).toHaveValue('4');
  await stored(page);

  expectOk(await manager.user.call('PATCH', `/data/psa_project/${projects[1].id}`, { time_entry_locked: true }), 'lock');
  try {
    await submit.click();
    const answer = page.getByRole('dialog');
    await expect(answer).toContainText('Beacon is locked, so this timesheet cannot be submitted.');
    await expect(answer.getByText(/^Atlas ·/)).toBeVisible();
    expect(await statesOf(cem)).toEqual({ Atlas: 'submitted', Beacon: 'draft' });
    await answer.getByRole('button', { name: 'Close', exact: true }).first().click();
    await expect(answer).toHaveCount(0);
  } finally {
    expectOk(await manager.user.call('PATCH', `/data/psa_project/${projects[1].id}`, { time_entry_locked: false }), 'unlock');
  }
  await expect(cell(page, 0, 0)).toBeDisabled();
  await expect(cell(page, 1, 0)).toBeEnabled();
  // The notes of a submitted timesheet are closed too. Atlas is the first of the two entries of that day.
  const noteOf = (name: string) => notes(page).locator('tbody tr', { hasText: name }).locator('[data-cell$="-3"]').first();
  await expect(noteOf('Beacon')).toBeEnabled();
  await expect(noteOf('Atlas')).toBeDisabled();

  const [{ id }] = await query(`select r.id from sys_approval_request r join psa_timesheet t on t.id = r.record_id where t.owner_id = '${cem.id}' and r.status = 'pending'`);
  expectOk(await manager.user.call('POST', `/approvals/requests/${id}/reject`, { comment: 'Tuesday is missing' }), 'reject');
  await expect.poll(() => statesOf(cem), { timeout: 20_000 }).toMatchObject({ Atlas: 'rejected' });
  await page.reload();
  await expect(hours(page).getByText('Tuesday is missing')).toBeVisible();
  await cell(page, 0, 1).fill('3');
  await stored(page);
  await submit.click();
  await expect(page.getByRole('dialog').getByText(/^Atlas ·/)).toBeVisible();
  expect(await statesOf(cem)).toEqual({ Atlas: 'submitted', Beacon: 'submitted' });

  const [waits] = await query(`select r.id from sys_approval_request r join psa_timesheet t on t.id = r.record_id where t.owner_id = '${cem.id}' and t.psa_project = '${projects[0].id}' and r.status = 'pending'`);
  expectOk(await manager.user.call('POST', `/approvals/requests/${waits.id}/approve`, { comment: 'ok' }), 'approve');
  await expect.poll(() => statesOf(cem), { timeout: 20_000 }).toMatchObject({ Atlas: 'approved' });
  await page.reload();
  await expect(cell(page, 0, 0)).toBeDisabled();
  await expect(noteOf('Atlas')).toBeDisabled();
});

test('a refusal says why above the rows, and what is typed stays', async ({ page }) => {
  const dan = team[3];
  await openWeek(page, dan);
  await cell(page, 0, 0).fill('4');
  await cell(page, 1, 0).fill('99');
  await saveOf(page, 'Hours').click();
  const why = page.getByText(/^"99" on \d{4}-\d\d-\d\d are no hours of a day\./);
  await expect(why).toBeVisible();
  expect((await why.boundingBox())!.y).toBeLessThan((await hours(page).boundingBox())!.y);
  await expect(cell(page, 0, 0)).toHaveValue('4');
  await expect(cell(page, 1, 0)).toHaveValue('99');
  expect(await entriesOf(dan)).toEqual([]);
});

test('Nothing to Book is set and taken away on the page', async ({ page }) => {
  const eve = team[4];
  await openWeek(page, eve);
  await named(page, 'Submit Week').click();
  const answer = page.getByRole('dialog');
  await expect(answer).toContainText('There is nothing left to submit in this week. If hours are missing, save them first.');
  await answer.getByRole('button', { name: 'Close', exact: true }).first().click();
  await named(page, 'Nothing to Book').click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button').last().click();
  const back = named(page, 'There Is Something to Book');
  await expect(back).toBeVisible();
  await expect(page.getByRole('button', { name: 'Submit Week' })).toHaveCount(0);
  await back.click();
  await expect(named(page, 'Nothing to Book')).toBeVisible();
});

test('somebody without a project reads what to do next, and finds their other weeks beside this one', async ({ page }) => {
  await openWeek(page, team[6]);
  await expect(page.getByText('Each job you are on has a row. Is one missing, or are there none? Ask the project manager to put you on the job.')).toBeVisible();
  await expect(hours(page)).toContainText('No items');
  // Nothing is known of their hours a week here, and 0 would be wrong.
  await expect(page.getByText(/Hours a Week\s*—\s*Each job you are on/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Submit This Week' })).toHaveCount(0);
  const week = page.url().split('/').pop();
  await named(page, 'My Weeks').click();
  await expect(page).toHaveURL(/my_weeks/);
  await expect(page).not.toHaveURL(new RegExp(`${week}$`));
  await page.getByRole('button', { name: 'Open This Week' }).first().click();
  await expect(page).toHaveURL(new RegExp(`${week}$`));
});

test('a project manager who opens the week of somebody else sees no hours and no agreed hours', async ({ page }) => {
  const [{ id }] = await query(`select id from psa_person_week where person = '${team[0].id}' order by week_start limit 1`);
  await openAs(page, app, manager.user, `psa_person_week/record/${id}`);
  await expect(page.getByText('Week From').first()).toBeVisible();
  await expect(page.locator(SHEET)).toHaveCount(0);
  await expect(page.getByText('Hours a Week')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Submit Week' })).toHaveCount(0);
});

test.describe('on a phone', () => {
  const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13']; // a describe block cannot change the browser
  test.use(iPhone);

  test('a row opens as a form with its seven days, and five rows are filled in', async ({ page }) => {
    const fay = team[5];
    await openAs(page, app, fay.user);
    await named(page, 'My Week').click();
    await expect(page).toHaveURL(/psa_person_week\/record\//);
    const from = Date.now();
    for (const name of NAMES) {
      await page.getByText(`${name} · ${name} job`).filter({ visible: true }).first().click();
      await expect(page).toHaveURL(/psa_week_row\/record\//);
      for (const day of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']) await page.getByLabel(day, { exact: true }).filter({ visible: true }).fill('1,5');
      await expect(page.getByLabel('Sun', { exact: true }).filter({ visible: true })).toBeVisible();
      await page.getByRole('button', { name: 'Save', exact: true }).filter({ visible: true }).click();
      await expect(page).toHaveURL(/psa_person_week\/record\//);
    }
    console.log(`five rows on a phone: ${Date.now() - from} ms`);
    expect((await entriesOf(fay)).map((one) => one.hours)).toEqual(Array(25).fill(1.5));
    await expect(page.locator(SHEET).filter({ visible: true })).toHaveCount(0);
    await named(page, 'Submit Week').click();
    await expect(page.getByRole('dialog').getByText(/^Echo ·/)).toBeVisible();
    expect(new Set(Object.values(await statesOf(fay)))).toEqual(new Set(['submitted']));
    await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).first().click();
    await page.getByText('Atlas · Atlas job').filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/psa_week_row\/record\//);
    // A submitted row shows its days, and has nothing to type in.
    await expect(page.getByText('1,5').or(page.getByText('1.5', { exact: true })).filter({ visible: true }).first()).toBeVisible();
    // ⛔ Only once the page is at rest: before the form is loaded, there is no Save either.
    await page.waitForLoadState('networkidle');
    await expect(page.getByLabel('Mon', { exact: true }).filter({ visible: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Save', exact: true }).filter({ visible: true })).toHaveCount(0);
  });
});

/** ⛔ The last one: it closes time for everybody. */
test('hours of a closed day are refused with the day through which time is closed', async ({ page }) => {
  const dan = team[3];
  const [finance] = await people(app, 1, 'psa_finance');
  const [{ id, week }] = await query(`select id, week_start::date::text as week from psa_person_week where person = '${dan.id}' order by week_start limit 1`);
  const closed = new Date(Date.parse(week) + 2 * 86_400_000).toISOString().slice(0, 10);
  const [settings] = await query('select id from psa_settings');
  await openAs(page, app, dan.user, `psa_person_week/record/${id}`);
  await cell(page, 0, 0).fill('4');
  expectOk(await finance.user.action('psa_settings', 'close_time', { day: closed, waiting: 0 }, settings.id), 'close');
  await saveOf(page, 'Hours').click();
  await expect(page.getByText(new RegExp(`^Time is closed through ${closed}`))).toBeVisible();
  await expect(cell(page, 0, 0)).toHaveValue('4');
  expect(await entriesOf(dan)).toEqual([]);
});

import { devices, expect, test, type Page } from '@playwright/test';
import { expectOk, startApp, type RunningApp } from '../kit/app';
import { inPeople, people, staffedProject, type Person } from '../kit/people';
import { openAs } from './sign-in';

let app: RunningApp;
let manager: Person;
let finance: Person;
let member: Person;
let project: { id: string };
let managing: { id: string }; // the manager among the people, without the mark
test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await startApp('objectstack.config.ts');
  [manager] = await people(app, 1, 'psa_project_manager');
  [finance] = await people(app, 1, 'psa_finance');
  [member] = await people(app, 1, 'psa_team_member');
  project = await staffedProject(app, manager, [member], 'Harbor Rollout');
  managing = await inPeople(app, manager);
});
test.afterAll(() => app?.stop());

const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13']; // a describe block cannot change the browser
for (const [screen, use] of [['a computer', {}], ['a phone', iPhone]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('Finance sees the margin of a project, in a list of its own and on its record', async ({ page }) => {
      await openAs(page, app, finance.user, 'psa_project_cost');
      await page.getByText('Harbor Rollout').first().click();
      await expect(page.getByText('Gross Margin').first()).toBeVisible();
      await expect(page.getByText('10,000.00').first()).toBeVisible();
    });

    test('the project manager reads there why they see nothing, and sees their project once Finance has ticked Sees Cost', async ({ page }) => {
      await openAs(page, app, manager.user, 'psa_project_cost');
      await expect(page.getByText('A project accountant decides who sees cost')).toBeVisible();
      const mark = async (sees_cost: boolean) => expectOk(await finance.user.call('PATCH', `/data/psa_person/${managing.id}`, { sees_cost }), 'mark');
      await mark(true);
      await page.reload();
      await expect(page.getByText('Harbor Rollout').first()).toBeVisible();
      await expect(page.getByText('10,000.00').first()).toBeVisible();
      await mark(false);
    });

    test('an administrator without a position reads in the menu why money is closed, and opens the list from there', async ({ page }) => {
      await openAs(page, app, app.owner, 'psa_project');
      const entry = page.getByRole('link', { name: 'Project Margins', exact: true });
      if (screen === 'a phone') await page.goto(page.url().replace(/psa_project$/, ''));
      await entry.first().click();
      await expect(page.getByText('Cost and margin are closed to you')).toBeVisible();
      await expect(page.getByText(/Give yourself the position Project Accountant/)).toBeVisible();
      await expect(page.getByText('Harbor Rollout').first()).toBeVisible();
      // On a phone the note about positions that nobody holds lies over the link until it is closed.
      if (screen === 'a phone') await page.getByRole('button', { name: /Don.t show again/ }).click();
      await page.getByText(/View all \d+ records/).click();
      await expect(page).toHaveURL(/psa_project_cost/);
    });

    test('whoever holds a position opens the list from the same entry of the menu', async ({ page }) => {
      await openAs(page, app, finance.user, 'psa_project');
      if (screen === 'a phone') await page.goto(page.url().replace(/psa_project$/, ''));
      await page.getByRole('link', { name: 'Project Margins', exact: true }).first().click();
      await expect(page).toHaveURL(/psa_project_cost/);
      await expect(page.getByText('Harbor Rollout').first()).toBeVisible();
      await expect(page.getByText('Cost and margin are closed to you')).toHaveCount(0);
    });

    test('an administrator starts the nightly run, and nobody else has the button', async ({ page, browser }) => {
      const other = await (await browser.newContext(use)).newPage();
      await openAs(other, app, finance.user, 'psa_project_cost');
      await openAs(page, app, app.owner, 'psa_project_cost');
      const button = (on: Page) => on.getByText('Run the Nightly Run Now').first();
      for (const on of [page, other]) {
        await expect(on.getByText('Harbor Rollout').first()).toBeVisible();
        // On a phone the button is in the menu of the page.
        if (screen === 'a phone') await on.getByRole('button', { name: /More/ }).first().click();
      }
      await button(page).click();
      await expect(button(other)).toHaveCount(0);
      await page.getByRole('button', { name: 'Next' }).click();
      await expect(page.getByText(/The nightly run is done for \d{4}-\d{2}-\d{2}\./)).toBeVisible();
    });

    test('the project manager sees what the customer pays, and neither cost nor margin', async ({ page }) => {
      await openAs(page, app, manager.user, `psa_project/record/${project.id}`);
      await expect(page.getByText('Harbor Rollout').first()).toBeVisible();
      await expect(page.getByText('Contract Value').first()).toBeVisible();
      await expect(page.getByText(/Gross Margin|Labor Cost/)).toHaveCount(0);
    });

    test('a team member opens the same project and sees no money', async ({ page }) => {
      await openAs(page, app, member.user, `psa_project/record/${project.id}`);
      await expect(page.getByText('Harbor Rollout').first()).toBeVisible();
      await expect(page.getByText('Lock Time').first()).toBeVisible(); // the page is there, without the money
      await expect(page.getByText(/Gross Margin|Contract Value|Planned Revenue|Labor Cost|Billable Labor|Financials/)).toHaveCount(0);
    });
  });
}

for (const [n, [screen, use]] of ([['a computer', {}], ['a phone', iPhone]] as const).entries()) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a person gives one day for a new timesheet, and no form and no list offers to change its days', async ({ page }) => {
      const [monday, wednesday, sunday] = [4, 6, 10].map((day) => `2026-05-${String(day + 7 * n).padStart(2, '0')}`);
      await openAs(page, app, member.user, 'psa_timesheet/view/my_timesheets');
      await page.getByRole('button', { name: /^New/ }).first().click();
      const form = page.getByRole('dialog', { name: 'Create Timesheet' });
      await expect(form.getByText('Choose any day of the week')).toBeVisible();
      await expect(form.getByLabel('Period End')).toHaveCount(0);
      await form.getByRole('button', { name: 'Project', exact: true }).or(form.getByRole('combobox', { name: 'Project', exact: true })).click();
      await page.getByRole('option', { name: 'Harbor Rollout' }).first().click();
      await form.getByLabel('Period Start').fill(wednesday);
      await form.getByRole('button', { name: /^Create( Ctrl|$)/ }).click();
      await expect(form).toBeHidden();
      const made = () => app.database.query<{ id: string; name: string }>(`select id, name from psa_timesheet where period_start = '${monday}' and period_end = '${sunday}'`);
      await expect.poll(made).toEqual([{ id: expect.any(String), name: `Harbor Rollout · ${monday} – ${sunday}` }]);
      const [{ id }] = await made();

      await page.goto(`${app.origin}/_console/apps/app.objectstack.hotpsa/psa_timesheet/record/${id}`);
      if (screen === 'a phone') await page.getByRole('button', { name: 'More actions' }).click();
      await page.getByRole(screen === 'a phone' ? 'menuitem' : 'button', { name: 'Edit', exact: true }).click();
      const edit = page.getByRole('dialog', { name: 'Edit Timesheet' });
      await expect(edit.getByLabel('Notes')).toBeEditable();
      for (const label of ['Period Start', 'Period End']) await expect(edit.locator('input:enabled:not([readonly])').and(edit.getByLabel(label)), label).toHaveCount(0);

      if (screen === 'a phone') return; // a list is typed in on a computer only
      await page.goto(`${app.origin}/_console/apps/app.objectstack.hotpsa/psa_timesheet/view/my_timesheets`);
      const row = page.getByRole('row').filter({ hasText: `${monday} – ${sunday}` });
      for (const day of ['May 4, 2026', 'May 10, 2026']) {
        await row.getByText(day, { exact: true }).dblclick();
        await expect(page.getByText('This field is read-only.')).toBeVisible();
        await page.keyboard.press('Escape');
        await page.mouse.move(0, 0);
        await expect(page.getByText('This field is read-only.')).toBeHidden();
      }
    });
  });
}

test('an administrator creates a timesheet for somebody else and enters hours on it', async ({ page, browser }) => {
  const other = await browser.newPage();
  await openAs(other, app, member.user, 'psa_timesheet');
  await expect(other.getByRole('button', { name: 'New Timesheet', exact: true })).toBeVisible();
  await expect(other.getByRole('button', { name: 'New Timesheet for Somebody Else' })).toHaveCount(0);
  await other.close();
  // Nor does an administrator of the organization alone, whom the platform lets create nothing for others.
  const [boss] = await people(app, 1, 'psa_project_manager');
  const [row] = await app.database.query<{ id: string; organization_id: string }>(`select id, organization_id from sys_member where user_id = '${boss.id}'`);
  expectOk(await app.owner.call('POST', '/auth/organization/update-member-role', { memberId: row.id, organizationId: row.organization_id, role: 'admin' }), 'make them an administrator');
  const theirs = await browser.newPage();
  await openAs(theirs, app, boss.user, 'psa_timesheet');
  await expect(theirs.getByRole('button', { name: 'New Timesheet', exact: true })).toBeVisible();
  await expect(theirs.getByRole('button', { name: 'New Timesheet for Somebody Else' })).toHaveCount(0);
  await theirs.close();
  await openAs(page, app, app.owner, 'psa_timesheet');
  await page.getByRole('button', { name: 'New Timesheet for Somebody Else' }).click();
  const dialog = page.getByRole('dialog');
  for (const [field, name] of [['Person', member.user.email.split('@')[0]], ['Project', 'Harbor Rollout']]) {
    await dialog.getByRole('button', { name: field }).or(dialog.getByRole('combobox', { name: field })).first().click();
    await page.getByRole('option', { name: new RegExp(name) }).first().click();
  }
  await expect(dialog.getByLabel('Period End')).toHaveCount(0);
  await dialog.getByLabel('Period Start').fill('2026-04-08'); // a Wednesday. The timesheet begins on its Monday
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(page).toHaveURL(/psa_timesheet\/record\//);
  await page.getByRole('button', { name: 'New', exact: true }).click();
  const entry = page.getByRole('dialog', { name: 'Create Time Entry' });
  await entry.getByLabel('Date').fill('2026-04-07');
  await entry.getByLabel('Hours').fill('7');
  await entry.getByRole('button', { name: /^Create( Ctrl|$)/ }).click();
  await expect(entry).toBeHidden();
  const [sheet] = await app.database.query(`select owner_id, total_hours::float as hours, status from psa_timesheet where period_start = '2026-04-06'`);
  expect(sheet).toEqual({ owner_id: member.id, hours: 7, status: 'draft' });
});

test('a team member submits their week with the button', async ({ page, browser }) => {
  const entry = { psa_project: project.id, entry_date: '2026-03-04', hours: 8 };
  expectOk(await member.user.call('POST', '/data/psa_time_entry', entry), 'book');
  const [sheet] = await app.database.query<{ id: string }>(`select id from psa_timesheet where psa_project = '${project.id}' and period_start = '2026-03-02'`);
  // An administrator opens the same draft and has no button: only the person submits their hours.
  const other = await browser.newPage();
  await openAs(other, app, app.owner, `psa_timesheet/record/${sheet.id}`);
  await expect(other.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
  await expect(other.getByRole('button', { name: 'Submit', exact: true })).toHaveCount(0);
  await other.close();
  await openAs(page, app, member.user, `psa_timesheet/record/${sheet.id}`);
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(page.getByText(/submitted for approval/)).toBeVisible();
  const [{ status }] = await app.database.query<{ status: string }>(`select status from psa_timesheet where id = '${sheet.id}'`);
  expect(status).toBe('submitted');
});

test.describe('the menu entry Timesheets to Approve', () => {
  const holding = (...positions: string[]) => async () => {
    const [person] = await people(app, 1, positions[0]);
    for (const position of positions.slice(1)) {
      expectOk(await app.owner.call('POST', '/data/sys_user_position', { user_id: person.id, position }), `assign ${position}`);
    }
    return person.user;
  };
  /** Who administers the organization, holds no position of the app and does not run the server. */
  const inTheOrganization = (role: 'admin' | 'owner') => async () => {
    const [user] = await app.users(1);
    const [row] = await app.database.query<{ id: string; organization_id: string }>(
      `select m.id, m.organization_id from sys_member m join sys_user u on u.id = m.user_id where u.email = '${user.email}'`,
    );
    const promotion = { memberId: row.id, organizationId: row.organization_id, role };
    expectOk(await app.owner.call('POST', '/auth/organization/update-member-role', promotion), `make them ${role}`);
    return user;
  };

  for (const [who, signIn, entries] of [
    ['a team member does not find', async () => member.user, 0],
    ['a project manager finds', async () => manager.user, 1],
    ['a delivery lead finds', holding('psa_delivery_lead'), 1],
    ['a team member who also manages projects finds', holding('psa_team_member', 'psa_project_manager'), 1],
    ['the administrator who set the app up finds', async () => app.owner, 1],
    ['an administrator of the organization finds', inTheOrganization('admin'), 1],
    ['an owner of the organization finds', inTheOrganization('owner'), 1],
    ['an administrator of the platform finds', async () => (await app.users(1, 'admin_full_access'))[0], 1],
  ] as const) {
    test(`${who} it`, async ({ page }) => {
      await openAs(page, app, await signIn());
      await expect(page.getByRole('link', { name: 'My Timesheets', exact: true })).toBeVisible(); // the menu is there
      await expect(page.getByRole('link', { name: 'Timesheets to Approve', exact: true })).toHaveCount(entries);
    });
  }
});

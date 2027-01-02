// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { devices, expect, test, type Page } from '@playwright/test';
import { expectOk, startApp, type RunningApp } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';
import { openAs } from './sign-in';

/** Who changes *Billable* of a job or the billing type of a project reads first that it changes all hours so far, and can say no (rule 4). */
let app: RunningApp;
let manager: Person;
let member: Person;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await startApp('objectstack.config.ts');
  [manager] = await people(app, 1, 'psa_project_manager');
  [member] = await people(app, 1, 'psa_team_member');
});
test.afterAll(() => app?.stop());

/** What is done seldom stands in the menu beside Edit. */
const choose = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'More actions', exact: true }).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
};
const openEdit = async (page: Page, phone: boolean, what: string) => {
  if (phone) await choose(page, 'Edit');
  else await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const form = page.getByRole('dialog', { name: `Edit ${what}` });
  await expect(form).toBeVisible();
  return form;
};

const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13']; // a describe block cannot change the browser
for (const [screen, use, phone] of [['a computer', {}, false], ['a phone', iPhone, true]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);
    let project: { id: string; job: string };
    test.beforeAll(async () => {
      project = await staffedProject(app, manager, [member], `Billed on ${screen}`);
      const { data } = expectOk(await member.user.call('POST', '/data/psa_time_entry', { psa_project: project.id, entry_date: phone ? '2026-03-10' : '2026-03-03', hours: 2 }), 'book');
      expectOk(await member.user.call('PATCH', `/data/psa_timesheet/${(data.record ?? data).psa_timesheet}`, { status: 'submitted' }), 'submit');
    });
    const stored = async () => (await app.database.query<{ is_billable: boolean; billing_type: string }>(
      `select j.is_billable, p.billing_type from psa_project_job j join psa_project p on p.id = j.psa_project where j.id = '${project.job}'`))[0];

    test('the page of a job says what Billable changes before it is saved, and No leaves it as it was', async ({ page }) => {
      await openAs(page, app, manager.user, `psa_project_job/record/${project.job}`);
      await expect(page.getByText('Submitted Hours').first()).toBeVisible();
      await expect(page.getByText('200.00').first()).toBeVisible();
      const form = await openEdit(page, phone, 'Job');
      await expect(form.getByRole('group', { name: 'Billable Yes' })).toBeVisible(); // shown, and not offered
      await page.keyboard.press('Escape');
      await expect(form).toBeHidden();

      const sentence = page.getByText(/This changes all hours on .* so far, approved ones and those on closed days too/);
      await choose(page, 'Make Not Billable');
      await expect(sentence).toBeVisible();
      await page.getByRole('button', { name: 'Cancel' }).click();
      await expect(sentence).toBeHidden();
      expect(await stored()).toMatchObject({ is_billable: true });

      await choose(page, 'Make Not Billable');
      await expect(sentence).toBeVisible();
      await page.getByRole('button', { name: 'Make Not Billable', exact: true }).click();
      await expect.poll(stored).toMatchObject({ is_billable: false });
      await expect(page.getByText('200.00')).toHaveCount(0);
      await choose(page, 'Make Billable');
      await expect(sentence).toBeVisible();
      await page.getByRole('button', { name: 'Make Billable', exact: true }).click();
      await expect.poll(stored).toMatchObject({ is_billable: true });
    });

    test('the page of a project says what the billing type changes before it is saved, and No leaves it as it was', async ({ page }) => {
      await openAs(page, app, manager.user, `psa_project/record/${project.id}`);
      await expect(page.getByRole('heading', { name: `Billed on ${screen}` })).toBeVisible();
      const form = await openEdit(page, phone, 'Project');
      await expect(form.getByRole('group', { name: 'Billing Type Time and Materials' })).toBeVisible(); // shown, and not offered
      await page.keyboard.press('Escape');
      await expect(form).toBeHidden();

      const dialog = page.getByRole('dialog', { name: 'Change Billing Type' });
      const chooseNonBillable = async () => {
        await choose(page, 'Change Billing Type');
        await expect(dialog.getByText(/This changes all hours on .* so far, approved ones and those on closed days too/)).toBeVisible();
        await dialog.getByRole('combobox', { name: 'Billing Type' }).click();
        await page.getByRole('option', { name: 'Non-billable' }).click();
      };
      await chooseNonBillable();
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(dialog).toBeHidden();
      expect(await stored()).toMatchObject({ billing_type: 'time_and_materials' });
      await chooseNonBillable();
      await dialog.getByRole('button', { name: 'Change Billing Type' }).last().click();
      await expect(dialog).toBeHidden();
      await expect.poll(stored).toMatchObject({ billing_type: 'non_billable' });
    });
  });
}

test('a team member reads the hours of a job and no amount, and has none of these buttons', async ({ page }) => {
  const { id, job } = await staffedProject(app, manager, [member], 'Read by the team');
  await openAs(page, app, member.user, `psa_project_job/record/${job}`);
  const without = async (name: string) => {
    await page.getByRole('button', { name: 'More actions', exact: true }).click();
    await expect(page.getByRole('menuitem').first()).toBeVisible();
    await expect(page.getByRole('menuitem', { name })).toHaveCount(0);
  };
  for (const hours of ['Approved Hours', 'Submitted Hours', 'Not Submitted']) await expect(page.getByText(hours, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/Approved Amount|Submitted Amount|Bill Rate/)).toHaveCount(0);
  await without('Make Not Billable');
  await page.goto(`${app.origin}/_console/apps/app.objectstack.hotpsa/psa_project/record/${id}`);
  await expect(page.getByText('Lock Time').first()).toBeVisible();
  await without('Change Billing Type');
});

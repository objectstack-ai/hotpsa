// Copyright (C) 2027 ObjectStack AI LLC. AGPL-3.0-only.

import { devices, expect, test } from '@playwright/test';
import { expectOk, startApp, type RunningApp } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';
import { openAs } from './sign-in';

let app: RunningApp;
let former: Person;
let next: Person;
let lead: Person;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await startApp('objectstack.config.ts');
  [former, next] = await people(app, 2, 'psa_project_manager');
  [lead] = await people(app, 1, 'psa_delivery_lead');
});
test.afterAll(() => app?.stop());

const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13']; // a describe block cannot change the browser
for (const [screen, use] of [['a computer', {}], ['a phone', iPhone]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use({ ...use, actionTimeout: 15_000 });

    test('who takes a project over finds its approved hours on the project, and sends them back', async ({ page }) => {
      const [person] = await people(app, 1, 'psa_team_member');
      const project = await staffedProject(app, former, [person], `Onyx on ${screen}`);
      await person.user.create('psa_time_entry', { psa_project: project.id, entry_date: '2026-03-04', hours: 8 });
      const [{ id, name }] = await app.database.query<{ id: string; name: string }>(`select id, name from psa_timesheet where psa_project = '${project.id}'`);
      expectOk(await person.user.call('PATCH', `/data/psa_timesheet/${id}`, { status: 'submitted' }), 'submit');
      const [request] = await app.database.query<{ id: string }>(`select id from sys_approval_request where record_id = '${id}'`);
      expectOk(await former.user.call('POST', `/approvals/requests/${request.id}/approve`, { comment: 'ok' }), 'approve');
      expectOk(await lead.user.call('PATCH', `/data/psa_project/${project.id}`, { project_manager: next.id }), 'another manager');

      await openAs(page, app, next.user, `psa_project/record/${project.id}`);
      await expect(page.getByText(`Onyx on ${screen}`).filter({ visible: true }).first()).toBeVisible();
      const sheet = page.getByText(name).filter({ visible: true }).first();
      // Its tab stands under "More" where the row is too narrow for it, which is known only once the other tabs have their numbers.
      await expect(async () => {
        const tab = page.getByRole('tab', { name: /^Timesheets/ }).filter({ visible: true });
        const more = page.getByLabel(/^\d+ more tabs$/);
        if (!(await tab.count())) await more.click({ timeout: 2_000 });
        await tab.or(page.getByRole('menuitem', { name: /^Timesheets/ })).or(page.getByRole('menuitemradio', { name: /^Timesheets/ })).first().click({ timeout: 2_000 });
        await expect(sheet).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 30_000 });
      await sheet.click();
      await expect(page.getByRole('heading', { name }).filter({ visible: true }).first()).toBeVisible();
      // On a computer it opens beside the project, with its buttons under "More".
      const button = page.getByRole('button', { name: 'Send Back', exact: true }).or(page.getByRole('menuitem', { name: 'Send Back' })).filter({ visible: true }).first();
      if (screen === 'a computer') await page.getByRole('dialog').getByRole('button', { name: /More|actions/i }).first().click();
      await button.click();
      const dialog = page.getByRole('dialog', { name: 'Send Back' });
      await dialog.getByLabel('Reason').fill('Wednesday belongs to another project');
      await dialog.getByRole('button', { name: 'Send Back', exact: true }).click();
      await expect.poll(async () => (await app.database.query(`select status, sent_back_reason from psa_timesheet where id = '${id}'`))[0]).toEqual({ status: 'draft', sent_back_reason: 'Wednesday belongs to another project' });
    });
  });
}

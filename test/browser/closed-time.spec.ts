import { devices, expect, test, type Page } from '@playwright/test';
import { expectOk, startApp, type RunningApp } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';
import { openAs } from './sign-in';

let app: RunningApp;
let manager: Person;
let finance: Person;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await startApp('objectstack.config.ts');
  [manager] = await people(app, 1, 'psa_project_manager');
  [finance] = await people(app, 1, 'psa_finance');
});
test.afterAll(() => app?.stop());

const closedThrough = async () => (await app.database.query<{ day: string | null }>('select closed_through::text as day from psa_settings'))[0].day?.slice(0, 10) ?? null;
/** On a phone a button can stand in the menu of the page. */
const press = async (page: Page, name: string) => {
  const main = page.getByRole('main');
  const button = main.getByRole('button', { name, exact: true }).or(page.getByRole('menuitem', { name, exact: true }));
  // While the menu is open nothing else on the page is found, so the button gets its time first.
  if (!(await button.first().waitFor({ timeout: 5_000 }).then(() => true, () => false))) await main.getByRole('button', { name: 'More actions' }).last().click();
  await button.first().click();
};

const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13']; // a describe block cannot change the browser
for (const [screen, use, from, through] of [['a computer', {}, '2026-03-03', '2026-03-04'], ['a phone', iPhone, '2026-04-07', '2026-04-08']] as const) {
  test.describe(`on ${screen}`, () => {
    test.use({ ...use, actionTimeout: 15_000 });

    test('a project accountant closes time, seeing what waits, and opens days again; the manager sends a timesheet back', async ({ page, browser }) => {
      test.slow(); // three people open the app
      const [person] = await people(app, 1, 'psa_team_member');
      const project = await staffedProject(app, manager, [person], `Quartz on ${screen}`);
      expectOk(await person.user.call('POST', '/data/psa_time_entry', { psa_project: project.id, entry_date: through, hours: 8 }), 'book');
      const [{ id }] = await app.database.query<{ id: string }>(`select id from psa_timesheet where psa_project = '${project.id}'`);

      await openAs(page, app, finance.user);
      await page.getByRole('link', { name: 'Closed Time' }).click();
      await expect(page.getByText('Estimate Old After (Days)').first()).toBeVisible();
      await press(page, 'Close Time');
      const closing = page.getByRole('dialog', { name: 'Close Time' });
      await closing.getByLabel('Close Through').fill(through);
      await page.keyboard.press('Tab');
      await expect(closing.getByText(`Quartz on ${screen}`)).toBeVisible();
      await closing.getByRole('button', { name: 'Close Time', exact: true }).click();
      await expect.poll(closedThrough).toBe(through);
      await expect(closing).toBeHidden();

      await press(page, 'Open Time Again');
      const opening = page.getByRole('dialog', { name: 'Open Time Again' });
      await opening.getByLabel('First Day That Opens Again').fill(from);
      await page.keyboard.press('Tab');
      await expect(opening.getByText(through)).toBeVisible(); // the dialog grows as the day comes in, and the button moves
      await opening.getByRole('button', { name: 'Open These Days Again', exact: true }).click();
      await expect.poll(closedThrough).toBe(new Date(Date.parse(from) - 86_400_000).toISOString().slice(0, 10));

      expectOk(await person.user.call('PATCH', `/data/psa_timesheet/${id}`, { status: 'submitted' }), 'submit');
      const [request] = await app.database.query<{ id: string }>(`select id from sys_approval_request where record_id = '${id}'`);
      expectOk(await manager.user.call('POST', `/approvals/requests/${request.id}/approve`, { comment: 'ok' }), 'approve');
      const ofTheirOwn = await browser.newContext(use);
      const ofManager = await ofTheirOwn.newPage();
      await openAs(ofManager, app, manager.user, `psa_timesheet/record/${id}`);
      await press(ofManager, 'Send Back');
      const back = ofManager.getByRole('dialog', { name: 'Send Back' });
      await back.getByLabel('Reason').fill('Wednesday belongs to another project');
      await back.getByRole('button', { name: 'Send Back', exact: true }).click();
      await expect.poll(async () => (await app.database.query(`select status, sent_back_reason from psa_timesheet where id = '${id}'`))[0]).toEqual({ status: 'draft', sent_back_reason: 'Wednesday belongs to another project' });
      await ofTheirOwn.close();

      const again = await browser.newContext(use);
      const ofPerson = await again.newPage();
      await openAs(ofPerson, app, person.user, `psa_timesheet/record/${id}`);
      await expect(ofPerson.getByText('Wednesday belongs to another project').filter({ visible: true }).first()).toBeVisible();
      await again.close();
    });
  });
}

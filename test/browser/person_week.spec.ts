import { devices, expect, test } from '@playwright/test';
import { expectOk, startApp, type RunningApp } from '../kit/app';
import { people, staffedProject, type Person } from '../kit/people';
import { openAs } from './sign-in';

let app: RunningApp;
let manager: Person;
let team: Person[];
test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await startApp('objectstack.config.ts');
  [manager] = await people(app, 1, 'psa_project_manager');
  team = await people(app, 4, 'psa_team_member');
  await staffedProject(app, manager, team, 'Harbor Rollout');
});
test.afterAll(() => app?.stop());

const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13']; // a describe block cannot change the browser
const nameOf = async ({ id }: Person) => (await app.database.query<{ name: string }>(`select name from sys_user where id = '${id}'`))[0].name;
const weekOf = async ({ id }: Person) =>
  (await app.database.query<{ id: string; nothing_to_book: boolean; nothing_set_by: string | null; not_submitted: boolean }>(`select * from psa_person_week where person = '${id}' and week_start::date = '2026-03-02'`))[0];

/** The run of Monday, which the tests below need too: one that fails starts an app of its own for the next. */
const ask = async () => expectOk(await app.owner.action('psa_person_week', 'remind_for_week', { monday: '2026-03-09' }), 'ask');

test('an administrator asks for a week by hand', async ({ page }) => {
  await openAs(page, app, app.owner, 'psa_person_week');
  await page.getByRole('button', { name: 'Ask for a Week' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input').first().fill('2026-03-09');
  await dialog.getByRole('button', { name: 'Ask', exact: true }).click();
  // The team, and the manager, who is on the project too.
  await expect(page.getByText('People asked: 5. Still to be asked: 0.')).toBeVisible();
});

test('a project accountant reads the week of somebody else, and has no button that would be refused', async ({ page }) => {
  await ask();
  const [finance] = await people(app, 1, 'psa_finance');
  const { id } = await weekOf(team[0]);
  await openAs(page, app, finance.user, `psa_person_week/record/${id}`);
  await expect(page.getByText('Week From').first()).toBeVisible();
  await expect(page.getByText('Missing in People').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nothing to Book', exact: true })).toHaveCount(0);
});

for (const [n, [screen, use]] of ([['a computer', {}], ['a phone', iPhone]] as const).entries()) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('the project manager finds who has not submitted in the menu, and says that one had nothing to book', async ({ page }) => {
      await ask();
      const name = await nameOf(team[n]);
      await openAs(page, app, manager.user);
      await page.getByRole('link', { name: 'Not Submitted' }).first().click();
      await expect(page.getByText(name).first()).toBeVisible();
      await page.getByText(name).first().click();
      await page.getByRole('button', { name: 'Nothing to Book', exact: true }).first().click();
      await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button').last().click();
      await expect(page.getByText(`Nothing to book for ${name} in this week.`)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Nothing to Book', exact: true })).toHaveCount(0);
      expect(await weekOf(team[n])).toMatchObject({ nothing_to_book: true, nothing_set_by: manager.id, not_submitted: false });
    });

    test('a person opens the reminder and says there that they had nothing to book', async ({ page }) => {
      await ask();
      const person = team[2 + n];
      const title = 'Your hours of the week from March 2, 2026 are not submitted';
      await expect.poll(async () => (await app.database.query(`select id from sys_inbox_message where user_id = '${person.id}'`)).length, { timeout: 30_000 }).toBe(1);
      await openAs(page, app, person.user);
      await expect(page.getByRole('button', { name: 'My Week', exact: true }).first()).toBeVisible();
      await expect(page.getByRole('link', { name: 'Not Submitted' })).toHaveCount(0);
      await page.getByRole('link', { name: /^(Notifications|Home)/ }).or(page.getByRole('button', { name: /^(Notifications|Home)/ })).last().click();
      await page.getByText(title).first().click();
      await page.getByRole('button', { name: 'Nothing to Book', exact: true }).first().click();
      await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button').last().click();
      await expect(page.getByText(/^Nothing to book for/)).toBeVisible();
      expect(await weekOf(person)).toMatchObject({ nothing_to_book: true, nothing_set_by: person.id, not_submitted: false });
    });
  });
}

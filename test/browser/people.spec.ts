import { devices, expect, test } from '@playwright/test';
import { startApp, type RunningApp } from '../kit/app';
import { people, type Person } from '../kit/people';
import { openAs } from './sign-in';

let app: RunningApp;
let lead: Person;
let finance: Person;
let member: Person;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await startApp('objectstack.config.ts');
  [lead] = await people(app, 1, 'psa_delivery_lead');
  [finance] = await people(app, 1, 'psa_finance');
  [member] = await people(app, 1, 'psa_team_member');
});
test.afterAll(() => app?.stop());

const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13']; // a describe block cannot change the browser
for (const [screen, use, somebody] of [['a computer', {}, () => lead], ['a phone', iPhone, () => finance]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a delivery lead adds a person, Finance lets them see cost, and a team member reads the name alone', async ({ page, browser }) => {
      test.slow(); // four people open the app
      const { user } = somebody();
      const name = user.email.split('@')[0];

      await openAs(page, app, lead.user, 'psa_person');
      await page.getByRole('button', { name: /^(New|Add|Create)\b/ }).first().click();
      const form = page.getByRole('dialog', { name: 'Create Person' });
      await expect(form.getByText('Hours a Week')).toBeVisible();
      await expect(form.getByText('Sees Cost')).toHaveCount(0);
      await form.getByRole('button', { name: 'User' }).click();
      await page.getByRole('option', { name: new RegExp(`^${name}`) }).click();
      await form.getByRole('button', { name: 'Create', exact: true }).click();
      await expect(form).toBeHidden();
      const made = () => app.database.query<{ id: string; sees_cost: boolean }>(`select id, sees_cost from psa_person where name = '${name}'`);
      await expect.poll(made).toEqual([{ id: expect.any(String), sees_cost: false }]);
      const [{ id }] = await made();

      const as = async (who: Person) => {
        const own = await browser.newContext(use);
        const opened = await own.newPage();
        await openAs(opened, app, who.user, `psa_person/record/${id}`);
        await expect(opened.getByText(name).first()).toBeVisible();
        return opened;
      };
      const ofFinance = await as(finance);
      // On a phone the button is in the menu of the page.
      const edit = ofFinance.getByRole('button', { name: 'Edit', exact: true }).or(ofFinance.getByRole('menuitem', { name: 'Edit', exact: true }));
      if (screen === 'a phone') await ofFinance.getByRole('button', { name: 'More actions' }).first().click();
      await edit.first().click();
      const editing = ofFinance.getByRole('dialog', { name: 'Edit Person' });
      await editing.getByRole('checkbox', { name: 'Sees Cost' }).click();
      await editing.getByRole('button', { name: 'Update' }).click();
      await expect.poll(async () => (await made())[0].sees_cost).toBe(true);

      const ofMember = await as(member);
      await expect(ofMember.getByText(/Hours a Week|Sees Cost/)).toHaveCount(0);
      const ofLead = await as(lead);
      await expect(ofLead.getByText('Hours a Week').first()).toBeVisible();
      await expect(ofLead.getByText('Sees Cost')).toHaveCount(0);
    });
  });
}

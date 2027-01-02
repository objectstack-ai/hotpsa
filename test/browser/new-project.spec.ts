import { devices, expect, test, type Page } from '@playwright/test';
import { startApp, type RunningApp } from '../kit/app';
import { inPeople, people, rateCard, type Person } from '../kit/people';
import { openAs } from './sign-in';

let app: RunningApp;
let manager: Person;
let colleague: Person;
let lead: Person;
let member: Person;
test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await startApp('objectstack.config.ts');
  [manager, colleague] = await people(app, 2, 'psa_project_manager');
  [lead] = await people(app, 1, 'psa_delivery_lead');
  [member] = await people(app, 1, 'psa_team_member');
  await lead.user.create('psa_customer', { name: 'Harbor' });
  await rateCard(app, 'Surveyor');
  await inPeople(app, member);
});
test.afterAll(() => app?.stop());

const name = (person: Person) => person.user.email.split('@')[0];
/** Opens the form of a new record, from the list that is shown. */
const openNew = async (page: Page, what: string) => {
  await page.getByRole('button', { name: /^New/ }).first().click();
  const form = page.getByRole('dialog', { name: `Create ${what}` });
  await expect(form).toBeVisible();
  return form;
};
type Form = Awaited<ReturnType<typeof openNew>>;
const choose = async (form: Form, field: string, option: string) => {
  await form.getByRole('button', { name: field, exact: true }).or(form.getByRole('combobox', { name: field, exact: true })).click();
  await form.page().getByRole('option', { name: option }).first().click();
};
const save = async (form: Form, button: 'Create' | 'Update' = 'Create') => {
  await form.getByRole('button', { name: new RegExp(`^${button}( Ctrl|$)`) }).click();
  await expect(form).toBeHidden();
};
const openEdit = async (page: Page, phone: boolean) => {
  if (phone) await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole(phone ? 'menuitem' : 'button', { name: 'Edit', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Edit Project' });
  await expect(form).toBeVisible();
  return form;
};
const today = () => {
  const now = new Date();
  return [now.getMonth() + 1, now.getDate(), now.getFullYear()].map((part) => String(part).padStart(2, '0')).join('/');
};

const { defaultBrowserType: _, ...iPhone } = devices['iPhone 13']; // a describe block cannot change the browser
for (const [screen, use, phone] of [['a computer', {}, false], ['a phone', iPhone, true]] as const) {
  test.describe(`on ${screen}`, () => {
    test.use(use);

    test('a project manager opens a project, adds a job, puts somebody on it, and the first hours wait in their Inbox', async ({ page, browser }) => {
      test.setTimeout(120_000);
      const project = `First steps on ${screen}`;
      await openAs(page, app, manager.user, 'psa_project');
      const form = await openNew(page, 'Project');
      await expect(form.getByRole('button', { name: 'Project Manager', exact: true })).toHaveText(name(manager));
      await form.getByLabel('Project Name').fill(project);
      await choose(form, 'Customer', 'Harbor');
      await choose(form, 'Billing Type', 'Time and Materials');
      await save(form);

      await page.goto(`${app.origin}/_console/apps/app.objectstack.hotpsa/psa_project/view/my_projects`);
      await page.getByText(project).first().click();
      await expect(page.getByRole('heading', { name: project })).toBeVisible();
      const openNewIn = async (list: RegExp, what: string) => {
        const tab = page.getByRole('tab', { name: list });
        // On a phone the tabs that find no room stand under More.
        const more = page.getByRole('button', { name: /more tabs?$/ });
        await expect(tab.or(more).first()).toBeVisible();
        if (!(await tab.isVisible())) {
          await more.click();
          await page.getByRole('menuitem', { name: list }).click();
        }
        if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click(); // the one that is open would show its menu
        await page.getByRole('tabpanel', { name: list }).getByRole('button', { name: 'New', exact: true }).click();
        return page.getByRole('dialog', { name: `Create ${what}` });
      };
      const job = await openNewIn(/^Jobs/, 'Job');
      await choose(job, 'Rate Card', 'Surveyor');
      await save(job); // the name and the price come from the rate card
      // On a phone the message lies over the list of the next form, and it stays as long as the pointer is on it.
      await page.mouse.move(0, 0);
      await expect(page.getByText(/^Job ".*" created$/)).toBeHidden();
      const staffing = await openNewIn(/Project Members/, 'Project Member');
      await choose(staffing, 'Person', name(member));
      await choose(staffing, 'Job', 'Surveyor');
      await save(staffing);

      const theirs = await (await browser.newContext(use)).newPage();
      await openAs(theirs, app, member.user, 'psa_time_entry/view/my_week_time');
      const entry = await openNew(theirs, 'Time Entry');
      await choose(entry, 'Project', project);
      await entry.getByLabel('Date').fill(today());
      await entry.getByLabel('Hours').fill('8');
      await save(entry);
      await theirs.goto(`${app.origin}/_console/apps/app.objectstack.hotpsa/psa_timesheet/view/my_week_timesheets`);
      await theirs.getByText(project).first().click();
      await theirs.getByRole('button', { name: 'Submit', exact: true }).click();
      await expect(theirs.getByText(/submitted for approval/)).toBeVisible();
      await theirs.context().close();

      await page.goto(`${app.origin}/_console/apps/app.objectstack.hotpsa/component/approvals/inbox`);
      await expect(page.getByText(project).filter({ visible: true }).first()).toBeVisible();
    });

    test('the form of a new project asks for what is known on the first day, and the rest comes with Edit', async ({ page }) => {
      await openAs(page, app, lead.user, 'psa_project');
      const form = await openNew(page, 'Project');
      const first = ['Project Name', 'Kind', 'Customer', 'Project Manager', 'Billing Type', 'Planned Start', 'Planned End', 'Contract Value'];
      const later = ['Status', 'Description', 'Won From', 'Actual Start', 'Actual End', 'Lock Time'];
      const field = (within: Form, label: string) => within.getByLabel(new RegExp(`^${label}\\s*\\*?$`)).first();
      for (const label of first) await expect(field(form, label), label).toBeVisible();
      for (const label of [...later, 'Project Owner']) await expect(field(form, label), label).toHaveCount(0);
      // A delivery lead does not hold the position Project Manager, so nobody is proposed.
      await expect(form.getByRole('button', { name: 'Project Manager', exact: true })).toHaveText('Select…');

      const customer = (await app.database.query<{ id: string }>(`select id from psa_customer where name = 'Harbor'`))[0].id;
      const { id } = await lead.user.create('psa_project', { name: `Edited on ${screen}`, psa_customer: customer, kind: 'delivery', billing_type: 'fixed_fee' });
      await page.goto(`${app.origin}/_console/apps/app.objectstack.hotpsa/psa_project/record/${id}`);
      const edit = await openEdit(page, phone);
      for (const label of [...first, ...later]) await expect(field(edit, label), label).toBeAttached();
    });

    test('another manager is chosen in the same form, on a new project and on one that was made by mistake, which is then theirs', async ({ page }) => {
      await openAs(page, app, manager.user, 'psa_project');
      const managedBy = async (project: string) =>
        (await app.database.query<{ project_manager: string; person: string; responsibility: string }>(
          `select p.project_manager, m.person, m.responsibility from psa_project p join psa_project_member m on m.psa_project = p.id where p.name = '${project}'`,
        ));
      const only = (person: Person) => [{ project_manager: person.id, person: person.id, responsibility: 'project_manager' }];
      const create = async (project: string, other?: Person) => {
        const form = await openNew(page, 'Project');
        await expect(form.getByText('the project is then theirs')).toBeVisible();
        await form.getByLabel('Project Name').fill(project);
        await choose(form, 'Customer', 'Harbor');
        await choose(form, 'Billing Type', 'Fixed Fee');
        if (other) await choose(form, 'Project Manager', name(other));
        await save(form);
      };
      const mistake = `Made by mistake on ${screen}`;
      await create(mistake);
      await expect(page.getByRole('heading', { name: mistake })).toBeVisible();
      expect(await managedBy(mistake)).toEqual(only(manager));
      const edit = await openEdit(page, phone);
      await choose(edit, 'Project Manager', name(colleague));
      await save(edit, 'Update');
      await expect.poll(() => managedBy(mistake)).toEqual(only(colleague));
      await page.reload();
      await expect(page.getByText('Record not found')).toBeVisible();

      await page.goto(`${app.origin}/_console/apps/app.objectstack.hotpsa/psa_project`);
      const forColleague = `For a colleague on ${screen}`;
      await create(forColleague, colleague);
      await expect.poll(() => managedBy(forColleague)).toEqual(only(colleague));
    });

    test('who starts a project without a manager reads what is missing and where to add it', async ({ page }) => {
      await openAs(page, app, lead.user, 'psa_project');
      await page.getByText('Clinic Operations Pilot').first().click(); // a demo project, which nobody manages yet
      await page.getByRole('button', { name: /^Stage: Unconfirmed/ }).click();
      await page.getByRole('menuitem', { name: /^Active/ }).click();
      await page.getByRole('button', { name: 'Move', exact: true }).click();
      await expect(page.getByText(/needs a project manager.*Edit the project.*under Project Manager/).first()).toBeVisible();
    });
  });
}

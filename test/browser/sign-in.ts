import { expect, type Page } from '@playwright/test';
import type { RunningApp, User } from '../kit/app';

/** Signs a person in, in a browser of any language, and opens the app or a page of it, such as `psa_project`. */
export const openAs = async (page: Page, app: RunningApp, { email, password }: User, path = '') => {
  await page.goto(`${app.origin}/_console/`);
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  await page.keyboard.press('Enter');
  // Signing in loads the console again. Opening a page before that is over fails, because the console interrupts it.
  await expect(page).toHaveURL(/\/(apps|home)\b/, { timeout: 30_000 });
  await expect(page.locator('input[type=password]')).toBeHidden();
  await page.goto(`${app.origin}/_console/apps/app.objectstack.hotpsa/${path}`);
};

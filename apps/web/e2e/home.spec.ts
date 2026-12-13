import { expect, test } from '@playwright/test';

import { messages } from '../lib/messages/vi';

test('home page shows the project name and build status', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle(messages.app.name);
  await expect(page.getByRole('heading', { level: 1, name: messages.app.name })).toBeVisible();
  await expect(page.getByText(messages.home.status)).toBeVisible();
});

test('home page does not scroll horizontally', async ({ page }) => {
  await page.goto('/');

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

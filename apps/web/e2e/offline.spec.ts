import { expect, test } from '@playwright/test';

test('without internet the app still opens and shows the last known scorecard with its time', async ({ page, context }) => {
  await page.goto('/match/demo');
  await expect(page.getByRole('region', { name: 'Ball by ball' }).getByRole('listitem').first()).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready); // the files are stored now

  await context.setOffline(true);
  await page.goto('/match/demo/scorecard'); // a fresh start, not just a lost connection
  await expect(page.getByText(/You are offline\. Last known score from \d\d?:\d\d:\d\d/)).toBeVisible();
  await expect(page.getByRole('table').first()).toBeVisible();

  await page.goto('/match/demo/ask');
  await expect(page.getByRole('button', { name: 'Who is the top scorer?' })).toBeDisabled();

  await context.setOffline(false);
  await expect(page.getByText(/You are offline/)).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Who is the top scorer?' })).toBeEnabled();
});

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/** A new fan for every test, so tests never depend on each other. */
async function signUp(page: Page) {
  const id = crypto.randomUUID();
  await page.goto('/signup');
  await page.getByLabel('Name').fill('E2E Fan');
  await page.getByLabel('Email').fill(`e2e-${id}@example.test`);
  await page.getByLabel('Password').fill(`e2e-pass-${id}`);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/match\/demo$/);
  await expect(page.getByText('Live', { exact: true }).first()).toBeVisible();
}

/** On a laptop the prediction is always visible and has no tab. */
async function openTab(page: Page, name: string) {
  const tab = page.getByRole('tab', { name });
  if (await tab.count()) await tab.click();
}

test('sign up, predict the next over, see the pick waiting', async ({ page }) => {
  await signUp(page);
  await openTab(page, 'Predict');
  // The over may start at this very moment; then the next one opens and we choose again.
  await expect(async () => {
    await page.getByRole('button', { name: '6–10' }).click({ timeout: 1000 });
    await expect(page.getByText('Locked in: 6–10')).toBeVisible({ timeout: 2000 });
  }).toPass();
  await expect(page.getByText('Waiting for the over').first()).toBeVisible();
});

test('send a chat message; an abusive one stays in the field', async ({ page }) => {
  await signUp(page);
  await openTab(page, 'Chat');
  const text = `What an over ${crypto.randomUUID()}`;
  await page.getByLabel('Message', { exact: true }).fill(text);
  await page.keyboard.press('Enter');
  await expect(page.getByText(text)).toHaveCount(1);

  await page.getByLabel('Message', { exact: true }).fill('you are a bastard');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Not sent. This breaks the chat rules.')).toBeVisible();
  await expect(page.getByLabel('Message', { exact: true })).toHaveValue('you are a bastard');
});

test('ask a question and get an answer from the match', async ({ page }) => {
  await page.goto('/match/demo/ask');
  await page.getByRole('button', { name: 'What is the required run rate?' }).click();
  const answer = page.getByRole('region', { name: 'Answers' }).getByRole('listitem').filter({ hasText: 'What is the required run rate?' }).first();
  await expect(answer).toContainText(/run|target|innings/i, { timeout: 15_000 });
});

test('a guest sees the live score, the question and the chat, and is asked to sign in', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Fan chat' })).toBeVisible();
  await page.getByRole('button', { name: '6–10' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText('Sign in to lock in 6–10')).toBeVisible();
});

test('the home page has one clear way into the match', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Watch the match' }).click();
  await expect(page).toHaveURL(/\/match\/demo$/);
});

test('a finished over is one line and opens its balls', async ({ page }) => {
  await page.goto('/match/demo');
  const over = page.getByRole('button', { name: /^Over \d+/ }).first();
  await over.click();
  await expect(over).toHaveAttribute('aria-expanded', 'true');
});

test('a fan cannot open the admin page', async ({ page }) => {
  await signUp(page);
  await page.goto('/admin');
  await expect(page.getByText('This page is for admins')).toBeVisible();
});

for (const path of ['/', '/login', '/match/demo', '/match/demo/scorecard', '/match/demo/predict', '/match/demo/chat', '/match/demo/ask', '/nope']) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`accessibility of ${path} (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.goto(path);
      await page.waitForTimeout(1500);
      const { violations } = await new AxeBuilder({ page }).analyze();
      const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(
        bad.map(
          (v) =>
            `${v.id}: ${v.nodes
              .map((n) => n.target.join(' '))
              .slice(0, 3)
              .join(' | ')}`,
        ),
      ).toEqual([]);
    });
  }
}

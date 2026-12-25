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

test('the chance to win, the turning points and the share text', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'share', { value: (data: ShareData) => void ((window as unknown as { shared: ShareData }).shared = data) }));
  await page.goto('/match/demo');
  await expect(page.getByRole('heading', { name: 'How the match swung' })).toBeVisible();
  await expect(page.getByText(/^[A-Z]{3} \d+%, [A-Z]{3} \d+%$/)).toBeVisible();
  await page.getByRole('button', { name: 'Share' }).click();
  const shared = await page.evaluate(() => (window as unknown as { shared: ShareData }).shared);
  expect(shared.text).toMatch(/\d+-\d+ \(\d+\.\d\) v .+\. (Chance to win: .+%\.|.+ won by .+\.|Match tied\.)/);
  expect(shared.url).toMatch(/\/match\/demo$/);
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

test('several questions at once: each one gets its answer, and the newest is in view', async ({ page }) => {
  await signUp(page); // guests share the limit of 10 questions a minute of their IP address
  await page.goto('/match/demo/ask');
  const answers = page.getByRole('region', { name: 'Answers' }).getByRole('listitem');
  const questions = ['What is the required run rate?', 'Who is the top scorer?', 'When did the wickets fall?', 'Who has hit the most sixes?'];
  for (const question of questions) await page.getByRole('button', { name: question }).click(); // without waiting for an answer
  await expect(answers.filter({ hasText: questions.at(-1)! }).first()).toBeInViewport();

  await page.getByLabel('Every answer comes from').fill('who will win the match?');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Checking the scorebook')).toHaveCount(0, { timeout: 25_000 });
  for (const question of questions) await expect(answers.filter({ hasText: question }).first()).toContainText(/run|target|innings|six|wicket/i);
  await expect(page.getByRole('button', { name: 'Ask again' })).toHaveCount(0);
});

test('a question that fails says so and can be asked again', async ({ page }) => {
  await page.route('**/api/**/ask', (route) => route.abort(), { times: 1 });
  await page.goto('/match/demo/ask');
  await page.getByRole('button', { name: 'Who is the top scorer?' }).click();
  await expect(page.getByText('No connection to the server')).toBeVisible();
  await page.getByRole('button', { name: 'Ask again' }).click();
  await expect(page.getByRole('region', { name: 'Answers' })).toContainText(/top scorer|level at the top|nobody/i, { timeout: 15_000 });
});

test('an email that is already taken: the fan is told why and gets in with the first password', async ({ page }) => {
  const email = `e2e-${crypto.randomUUID()}@example.test`;
  const submit = page.locator('form button[type=submit]');
  await page.request.post('/api/auth/signup', { data: { name: 'First', email, password: 'the-first-pass' } });

  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('something-else');
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('do not match');

  await page.getByRole('link', { name: 'Create an account' }).click();
  await expect(page.getByRole('heading', { name: 'Create an account' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByLabel('Email')).toHaveValue(email); // nothing has to be typed again
  await expect(page.getByLabel('Password')).toHaveValue('something-else');
  await page.getByLabel('Name').fill('Second');
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('no new one was made');

  await page.getByRole('link', { name: 'Sign in with this email' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue(email);
  await page.getByLabel('Password').fill('the-first-pass');
  await page.getByRole('button', { name: 'Show what I typed' }).click();
  await expect(page.getByLabel('Password')).toHaveAttribute('type', 'text');
  await submit.click();
  await expect(page).toHaveURL(/\/match\/demo$/);
});

test('two quick clicks on Create account make one account', async ({ page }) => {
  const statuses: number[] = [];
  page.on('response', (r) => r.url().endsWith('/auth/signup') && statuses.push(r.status()));
  await page.goto('/signup');
  await page.getByLabel('Name').fill('Quick');
  await page.getByLabel('Email').fill(`e2e-${crypto.randomUUID()}@example.test`);
  await page.getByLabel('Password').fill('quick-pass-1');
  await page.locator('form button[type=submit]').dblclick();
  await expect(page).toHaveURL(/\/match\/demo$/);
  expect(statuses).toEqual([201]);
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

test('the score stays on one line on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/match/demo');
  const score = page.locator('.score').first();
  await expect(score).toBeVisible();
  // The longest score there is, whatever the match shows right now.
  const box = await score.evaluate((el) => {
    el.textContent = '221-10';
    return { height: el.getBoundingClientRect().height, font: parseFloat(getComputedStyle(el).fontSize), page: document.documentElement.scrollWidth };
  });
  expect(box.height).toBeLessThan(box.font * 1.6);
  expect(box.page).toBe(320);

  await openTab(page, 'Scorecard');
  const line = page.getByRole('region', { name: 'Score', exact: true });
  await expect(score).toHaveCount(0); // the big card is gone, the small line is here
  await expect(line).toBeVisible();
  const height = await line.locator('p').first().evaluate((el) => ((el.textContent = 'GNG 221-10'), el.getBoundingClientRect().height));
  expect(height).toBeLessThan(40);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

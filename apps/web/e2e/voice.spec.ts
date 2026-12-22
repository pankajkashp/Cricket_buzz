import { expect, test, type Page } from '@playwright/test';

/** A test browser has no microphone, so the browser's speech recognition is replaced. Everything behind it is real. */
async function fakeSpeech(page: Page, outcome: { says: string } | { error: string } | null) {
  await page.addInitScript((o) => {
    class Fake {
      onresult?: (e: unknown) => void;
      onerror?: (e: unknown) => void;
      onend?: () => void;
      start() {
        setTimeout(() => {
          if (o && 'says' in o) {
            const result = (isFinal: boolean) => ({ results: [Object.assign([{ transcript: o.says }], { isFinal })] });
            this.onresult?.(result(false));
            setTimeout(() => (this.onresult?.(result(true)), this.onend?.()), 600);
          } else if (o) {
            this.onerror?.({ error: o.error });
            this.onend?.();
          }
        }, 300);
      }
      stop() {}
      abort() {}
    }
    const speech = o ? Fake : undefined;
    Object.assign(window, { SpeechRecognition: speech, webkitSpeechRecognition: speech });
  }, outcome);
  await page.goto('/match/demo/ask');
}

test('a spoken question is shown while it is heard, then asked and answered', async ({ page }) => {
  await fakeSpeech(page, { says: 'who is the top scorer' });
  await page.getByRole('button', { name: 'Ask by voice' }).click();
  await expect(page.getByText('Listening. Ask your question.')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveValue('who is the top scorer');
  const answer = page.getByRole('region', { name: 'Answers' }).getByRole('listitem').first();
  await expect(answer).toContainText('who is the top scorer');
  await expect(answer.getByText('Checking the scorebook')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Ask by voice' })).toBeVisible();
});

test('a blocked microphone is explained', async ({ page }) => {
  await fakeSpeech(page, { error: 'not-allowed' });
  await page.getByRole('button', { name: 'Ask by voice' }).click();
  await expect(page.getByText(/The microphone is blocked/)).toBeVisible();
});

test('a browser without speech recognition shows no microphone', async ({ page }) => {
  await fakeSpeech(page, null);
  await expect(page.getByRole('textbox')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ask by voice' })).toHaveCount(0);
});

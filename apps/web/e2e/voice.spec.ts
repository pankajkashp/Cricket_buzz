import { expect, test, type Page } from '@playwright/test';

/** A test browser has no microphone, so the browser's speech recognition is replaced. Everything behind it is real. */
async function fakeSpeech(page: Page, outcome: { says: string; phone?: 'never final, never ends' | 'every word final' } | { error: string } | null) {
  await page.addInitScript((o) => {
    class Fake {
      onstart?: () => void;
      onresult?: (e: unknown) => void;
      onerror?: (e: unknown) => void;
      onend?: () => void;
      start() {
        setTimeout(() => {
          if (o && 'says' in o && o.phone) {
            this.onstart?.();
            const words = o.says.split(' ');
            words.forEach((_, i) =>
              setTimeout(() => {
                const heard = [{ transcript: words.slice(0, i + 1).join(' ') }];
                this.onresult?.({ results: [Object.assign(heard, { isFinal: o.phone === 'every word final' })] });
              }, i * 200),
            );
          } else if (o && 'says' in o) {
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

for (const phone of ['never final, never ends', 'every word final'] as const) {
  test(`a phone browser (${phone}): the question is still asked, once`, async ({ page }) => {
    await fakeSpeech(page, { says: 'who is the top scorer', phone });
    await page.getByRole('button', { name: 'Ask by voice' }).click();
    const answers = page.getByRole('region', { name: 'Answers' }).getByRole('listitem');
    await expect(answers.first()).toContainText('who is the top scorer', { timeout: 10_000 });
    await expect(page.getByRole('button', { name: 'Ask by voice' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Answers' }).getByText('who is', { exact: false })).toHaveCount(1);
  });
}

test('a microphone that the phone stops is explained, not silent', async ({ page }) => {
  await fakeSpeech(page, { error: 'aborted' });
  await page.getByRole('button', { name: 'Ask by voice' }).click();
  await expect(page.getByText(/The microphone stopped/)).toBeVisible();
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

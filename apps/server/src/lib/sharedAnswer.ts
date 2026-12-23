/**
 * After every over all fans ask for the same thing in the same half second. This reads it from the database once
 * and gives everybody the same text.
 *
 * `version` is a small query whose result changes whenever the answer would. It is asked every time, so nobody ever
 * gets an old answer; only requests that arrive while that query is running share it.
 */
export function sharedAnswer(version: (id: string) => Promise<string>, load: (id: string) => Promise<unknown>) {
  const asking = new Map<string, Promise<string>>();
  const answers = new Map<string, { version: string; text: Promise<string> }>(); // one per id: the newest

  return async (id: string): Promise<string> => {
    let question = asking.get(id);
    if (!question) {
      question = version(id).finally(() => asking.delete(id));
      asking.set(id, question);
    }
    const now = await question;

    const known = answers.get(id);
    if (known?.version === now) return known.text;
    const answer = { version: now, text: load(id).then((value) => JSON.stringify(value)) };
    answers.set(id, answer);
    // A failed read must not be remembered. The caller gets the error through `text`.
    answer.text.catch(() => answers.get(id) === answer && answers.delete(id));
    return answer.text;
  };
}

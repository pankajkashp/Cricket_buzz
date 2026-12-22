import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { create } from 'zustand';
import { api, type ApiError } from '../lib/api';
import type { Answer } from '../lib/types';
import { retryAfter } from './ChatPanel';

const EXAMPLES = [
  'Who is the top scorer?',
  'Who has the best bowling figures?',
  'What is the required run rate?',
  'How many runs came in the last 5 overs?',
  'When did the wickets fall?',
  'Who has hit the most sixes?',
];

type Asked = Answer & { id: number; question: string };
/** Kept outside the component, so the answers are still there after a look at another tab. Newest first. */
const useAsked = create<{ matchId: string; list: Asked[] }>(() => ({ matchId: '', list: [] }));

function AnswerCard({ item }: { item: Asked }) {
  const refused = item.intent === 'UNSUPPORTED';
  return (
    <li className={`appear rounded-card bg-surface p-4 ${refused ? 'text-muted' : ''}`}>
      <p className="text-sm text-muted">{item.question}</p>
      <p className={refused ? '' : 'text-lg font-semibold leading-snug'}>{item.answer}</p>
      {item.evidence.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="min-h-11 cursor-pointer content-center font-semibold">Show supporting deliveries</summary>
          <ul className="divide-y divide-line">
            {item.evidence.map((e) => (
              <li key={e.seq} className="flex gap-3 py-2">
                <span className="w-10 flex-none font-display font-bold tabular-nums text-muted">{e.over}</span>
                {e.text}
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

export function AskPanel({ matchId }: { matchId: string }) {
  const [text, setText] = useState('');
  const asked = useAsked();
  const list = asked.matchId === matchId ? asked.list : [];

  const ask = useMutation<Answer, ApiError, string>({
    mutationFn: (question) => api(`/matches/${matchId}/ask`, { question }),
    onSuccess(answer, question) {
      useAsked.setState({ matchId, list: [{ ...answer, id: Date.now(), question }, ...list].slice(0, 20) });
      setText('');
    },
  });
  const submit = (question: string) => question.trim() && !ask.isPending && ask.mutate(question.trim());

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    submit(text);
  }

  return (
    <section aria-labelledby="ask-title" className="side-panel">
      <h2 id="ask-title" className="heading heading-block lg:sr-only">
        Ask the match
      </h2>
      <form onSubmit={onSubmit} className="grid gap-2">
        <label htmlFor="ask-text" className="text-muted">
          Every answer comes from the balls of this match.
        </label>
        <div className="flex gap-2">
          <input
            id="ask-text"
            className="field min-w-0"
            placeholder="Who is the top scorer?"
            autoComplete="off"
            enterKeyHint="search"
            maxLength={300}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" className="button px-4" disabled={ask.isPending || !text.trim()}>
            Ask
          </button>
        </div>
      </form>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" tabIndex={0} role="region" aria-label="Answers">
        <div role="status">{ask.isPending && <p className="py-2 text-muted">Checking the scorebook for “{ask.variables}”</p>}</div>
        {ask.error && (
          <p role="alert" className="border-l-2 border-wkt pl-3">
            {ask.error.status === 429 ? `You are asking too fast. Try again in ${Math.ceil(retryAfter(ask.error) / 1000)} s.` : ask.error.message}
          </p>
        )}
        <ol aria-live="polite" className="grid gap-3 py-2 empty:hidden">
          {list.map((item) => (
            <AnswerCard key={item.id} item={item} />
          ))}
        </ol>
        <h3 className="label mt-2">You can ask</h3>
        <ul className="mt-2 flex flex-wrap gap-2 pb-3">
          {EXAMPLES.map((question) => (
            <li key={question}>
              <button
                type="button"
                disabled={ask.isPending}
                onClick={() => submit(question)}
                className="min-h-11 rounded-full border-[1.5px] border-line px-4 text-left text-sm font-semibold"
              >
                {question}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

import { Mic, Volume2, VolumeX } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { create } from 'zustand';
import { api, ApiError } from '../lib/api';
import type { Answer } from '../lib/types';
import { canListen, canSpeak, readAloud, setReadAloud, useReadAloud, useVoice, type VoiceLang } from '../lib/voice';
import { retryAfter } from './ChatPanel';

const EXAMPLES = [
  'Who is the top scorer?',
  'Who will win?',
  'What was the turning point?',
  'Who has the best bowling figures?',
  'What is the required run rate?',
  'How many runs came in the last 5 overs?',
  'When did the wickets fall?',
  'Who has hit the most sixes?',
];

/** One question. It is on the screen from the tap on, and ends with an answer or with an error, never with nothing. */
type Asked = { id: number; question: string; answer?: Answer; error?: string };

/** Kept outside the component, so the answers are still there after a look at another tab. Newest first. */
const useAsked = create<{ matchId: string; list: Asked[] }>(() => ({ matchId: '', list: [] }));

const errorText = (err: unknown) => {
  if (!(err instanceof ApiError)) return 'Something went wrong. Try again.';
  return err.status === 429 ? `You are asking too fast. Try again in ${Math.ceil(retryAfter(err) / 1000)} s.` : err.message;
};

/** Every question runs on its own, so a slow answer never blocks the next question. */
async function askQuestion(matchId: string, question: string): Promise<void> {
  const { matchId: shown, list } = useAsked.getState();
  const before = shown === matchId ? list : [];
  if (before.some((a) => a.question === question && !a.answer && !a.error)) return; // already on its way
  const id = (before[0]?.id ?? 0) + 1;
  useAsked.setState({ matchId, list: [{ id, question }, ...before].slice(0, 20) });

  const result = await api<Answer>(`/matches/${matchId}/ask`, { question }).then(
    (answer) => ({ answer }),
    (err: unknown) => ({ error: errorText(err) }),
  );
  if ('answer' in result) readAloud(result.answer.answer);
  useAsked.setState((s) => (s.matchId === matchId ? { list: s.list.map((a) => (a.id === id ? { ...a, ...result } : a)) } : s));
}

function AnswerCard({ item, onRetry }: { item: Asked; onRetry: () => void }) {
  const { answer, error } = item;
  const refused = answer?.intent === 'UNSUPPORTED';
  return (
    <li className={`appear rounded-card bg-surface p-4 ${refused ? 'text-muted' : ''}`}>
      <p className="text-sm text-muted">{item.question}</p>
      {!answer && !error && <p className="breathe">Checking the scorebook</p>}
      {error && (
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3 border-l-2 border-wkt pl-3">
          <p>{error}</p>
          <button type="button" className="button button-quiet" onClick={onRetry}>
            Ask again
          </button>
        </div>
      )}
      {answer && <p className={refused ? '' : 'text-lg font-semibold leading-snug'}>{answer.answer}</p>}
      {answer && answer.evidence.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="min-h-11 cursor-pointer content-center font-semibold">Show supporting deliveries</summary>
          <ul className="divide-y divide-line">
            {answer.evidence.map((e) => (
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
  const [lang, setLang] = useState<VoiceLang>('en-IN');
  const aloud = useReadAloud((s) => s.on);
  const asked = useAsked();
  const list = asked.matchId === matchId ? asked.list : [];
  const answers = useRef<HTMLDivElement>(null);

  function submit(question: string) {
    if (!question.trim()) return;
    void askQuestion(matchId, question.trim());
    answers.current?.scrollTo({ top: 0 }); // the newest question is at the top: show it
  }
  function onSubmit(event: FormEvent) {
    event.preventDefault();
    submit(text);
    setText('');
  }
  const voice = useVoice(lang, setText, (spoken) => {
    submit(spoken);
    setText('');
  });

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
            placeholder={voice.listening ? 'Listening' : 'Who is the top scorer?'}
            autoComplete="off"
            enterKeyHint="search"
            maxLength={300}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {canListen && (
            <button
              type="button"
              aria-label={voice.listening ? 'Stop listening' : 'Ask by voice'}
              aria-pressed={voice.listening}
              onClick={voice.listening ? voice.stop : voice.start}
              className={`button button-quiet flex-none px-3 ${voice.listening ? 'text-live' : ''}`}
            >
              <Mic size={20} aria-hidden className={voice.listening ? 'breathe' : ''} />
            </button>
          )}
          <button type="submit" className="button px-4" disabled={!text.trim()}>
            Ask
          </button>
        </div>
        <p role="status" className={`text-sm ${voice.error ? 'border-l-2 border-wkt pl-3' : 'text-muted'} empty:hidden`}>
          {voice.listening ? 'Listening. Ask your question.' : voice.error}
        </p>
        <div className="flex flex-wrap gap-x-4 text-sm font-semibold">
          {canListen && (
            <button type="button" onClick={() => setLang(lang === 'en-IN' ? 'hi-IN' : 'en-IN')} className="min-h-11 text-muted">
              Speak in: <span className="text-text">{lang === 'en-IN' ? 'English' : 'Hindi'}</span>
            </button>
          )}
          {canSpeak && (
            <button type="button" aria-pressed={aloud} onClick={() => setReadAloud(!aloud)} className="flex min-h-11 items-center gap-1.5 text-muted">
              {aloud ? <Volume2 size={18} aria-hidden /> : <VolumeX size={18} aria-hidden />}
              Read answers aloud: <span className="text-text">{aloud ? 'on' : 'off'}</span>
            </button>
          )}
        </div>
      </form>
      {/* Above the answers, so they stay in the same place however many answers there are. */}
      <ul aria-label="You can ask" className={`mt-3 flex gap-2 pb-2 ${list.length > 0 ? 'overflow-x-auto' : 'flex-wrap'}`}>
        {EXAMPLES.map((question) => (
          <li key={question} className="flex-none">
            <button
              type="button"
              onClick={() => submit(question)}
              className="min-h-11 rounded-full border-[1.5px] border-line px-4 text-left text-sm font-semibold"
            >
              {question}
            </button>
          </li>
        ))}
      </ul>
      <div ref={answers} className="min-h-0 flex-1 overflow-y-auto overscroll-contain" tabIndex={0} role="region" aria-label="Answers">
        <ol aria-live="polite" className="grid gap-3 py-2 empty:hidden">
          {list.map((item) => (
            <AnswerCard key={item.id} item={item} onRetry={() => submit(item.question)} />
          ))}
        </ol>
      </div>
    </section>
  );
}

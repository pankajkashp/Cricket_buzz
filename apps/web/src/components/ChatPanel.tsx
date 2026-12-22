import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { api, type ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { addChatMessage, useChat } from '../lib/queries';
import type { ChatMessage } from '../lib/types';
import { SignInPrompt } from './SignInPrompt';
import { BallArt, EmptyState, ErrorState } from './states';

const MAX_LENGTH = 280;
const COUNTER_FROM = 240;

/** Counts down from the server's "try again in x ms". 0 = free to send. */
export function useCooldown(): [seconds: number, start: (ms: number) => void] {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (seconds === 0) return;
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  return [seconds, (ms) => setSeconds(Math.ceil(ms / 1000))];
}

export const retryAfter = (err: ApiError) => (err.details as { retryAfterMs?: number } | undefined)?.retryAfterMs ?? 10_000;

function Composer({ matchId }: { matchId: string }) {
  const queries = useQueryClient();
  const [text, setText] = useState('');
  const [wait, startWait] = useCooldown();

  const send = useMutation<{ message: ChatMessage }, ApiError, string>({
    mutationFn: (message) => api(`/matches/${matchId}/chat`, { text: message }),
    onSuccess({ message }) {
      addChatMessage(queries, matchId, message);
      setText('');
    },
    // The text stays in the field, so the fan can change it and send again.
    onError: (err) => err.status === 429 && startWait(retryAfter(err)),
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (text.trim() && !send.isPending && wait === 0) send.mutate(text.trim());
  }

  const error = send.error;
  const problem =
    !error || (error.status === 429 && wait === 0)
      ? ''
      : error.status === 422
        ? 'Not sent. This breaks the chat rules.'
        : error.status === 429
          ? `Too fast. You can send again in ${wait} s.`
          : error.message;
  return (
    <form onSubmit={onSubmit} className="grid gap-1.5 border-t border-line pt-3">
      <p id="chat-problem" role="alert" className="text-sm text-wkt empty:hidden">
        {problem}
      </p>
      <div className="flex gap-2">
        <label htmlFor="chat-text" className="sr-only">
          Message
        </label>
        <input
          id="chat-text"
          className="field min-w-0"
          placeholder="Say something about this over"
          autoComplete="off"
          enterKeyHint="send"
          maxLength={MAX_LENGTH}
          value={text}
          aria-describedby="chat-problem"
          onChange={(e) => {
            setText(e.target.value);
            if (error && error.status !== 429) send.reset();
          }}
        />
        <button type="submit" className="button px-4" disabled={wait > 0 || send.isPending || !text.trim()}>
          {wait > 0 ? `${wait} s` : 'Send'}
        </button>
      </div>
      {text.length >= COUNTER_FROM && (
        <p className="text-right text-sm tabular-nums text-muted">
          {text.length} of {MAX_LENGTH}
        </p>
      )}
    </form>
  );
}

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function Messages({ matchId }: { matchId: string }) {
  const userId = useAuth((s) => s.session?.user.id);
  const { data, error, refetch } = useChat(matchId);
  const box = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const newest = data?.at(-1)?.id;
  const [seen, setSeen] = useState(newest);

  const toBottom = () => box.current?.scrollTo({ top: box.current.scrollHeight });
  // Follow the chat only when the fan is at its end: never pull the page away from someone who reads back.
  useLayoutEffect(() => {
    if (atBottom.current) toBottom();
  }, [newest]);

  // The list gets shorter when the keyboard or an error line appears: stay at the end then too.
  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(() => atBottom.current && toBottom());
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [data === undefined]);

  function onScroll() {
    const { scrollHeight, scrollTop, clientHeight } = box.current!;
    atBottom.current = scrollHeight - scrollTop - clientHeight < 40;
    if (atBottom.current) setSeen(newest);
  }

  if (error && !data) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  if (!data) return <div role="status" aria-label="Loading the chat" className="skeleton min-h-0 flex-1" />;
  return (
    <div className="relative min-h-0 flex-1">
      <div ref={box} onScroll={onScroll} tabIndex={0} role="region" aria-label="Messages" className="h-full overflow-y-auto overscroll-contain">
        {data.length === 0 && (
          <EmptyState art={<BallArt />} title="Nobody has said anything yet">
            Start with what you think of this over.
          </EmptyState>
        )}
        <ol className="grid gap-3 pb-3">
          {data.map((m) => (
            <li key={m.id}>
              <p className="text-sm">
                <span className={`font-bold ${m.user.id === userId ? 'text-live' : ''}`}>{m.user.id === userId ? 'You' : m.user.name}</span>{' '}
                <time dateTime={m.createdAt} className="text-muted">
                  {time(m.createdAt)}
                </time>
              </p>
              {/* React writes this as text, never as HTML. */}
              <p className="wrap-anywhere">{m.text}</p>
            </li>
          ))}
        </ol>
      </div>
      {!atBottom.current && seen !== newest && (
        <button type="button" onClick={toBottom} className="button absolute inset-x-0 bottom-2 mx-auto w-fit">
          New messages
        </button>
      )}
    </div>
  );
}

export function ChatPanel({ matchId }: { matchId: string }) {
  const signedIn = useAuth((s) => s.session !== null);
  return (
    <section aria-labelledby="chat-title" className="side-panel">
      <h2 id="chat-title" className="heading heading-block lg:sr-only">
        Fan chat
      </h2>
      <Messages matchId={matchId} />
      {signedIn ? (
        <Composer matchId={matchId} />
      ) : (
        <div className="border-t border-line pt-3">
          <SignInPrompt>Sign in to join the chat.</SignInPrompt>
        </div>
      )}
    </section>
  );
}

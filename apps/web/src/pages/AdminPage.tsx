import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { EmptyState, ErrorState } from '../components/states';
import { api, DEMO_MATCH, type ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';

type Action = 'step' | 'pause' | 'resume' | 'reset';
type Result = { action: Action; lastSeq: number; status: 'LIVE' | 'PAUSED' };
type Metrics = { connections: Record<string, number>; messagesSent: number; slowClientDrops: number; lastBroadcastMs: number };

const DONE: Record<Action, string> = { step: 'Bowled one ball', pause: 'Paused', resume: 'Running again', reset: 'Started a new game' };

function Controls() {
  const queries = useQueryClient();
  const dialog = useRef<HTMLDialogElement>(null);
  const run = useMutation<Result, ApiError, Action>({
    mutationFn: (action) => api(`/matches/${DEMO_MATCH}/simulate`, { action }),
    onSuccess: () => queries.invalidateQueries({ queryKey: ['matches'] }),
  });
  const { data } = useQuery<{ matches: { status: string; lastSeq: number }[] }, ApiError>({
    queryKey: ['matches'],
    queryFn: () => api('/matches'),
    refetchInterval: 5000,
  });
  const match = data?.matches[0];
  const button = (action: Action, text: string) => (
    <button type="button" className="button button-quiet" disabled={run.isPending} onClick={() => run.mutate(action)}>
      {text}
    </button>
  );
  return (
    <section aria-labelledby="simulator-title" className="grid gap-4">
      <h2 id="simulator-title" className="heading heading-block">
        Simulator
      </h2>
      <p className="text-muted">{match ? `${match.status === 'LIVE' ? 'Running' : 'Paused'}, last ball ${match.lastSeq}` : 'Loading'}</p>
      <div className="flex flex-wrap gap-3">
        {button('step', 'Bowl one ball')}
        {match?.status === 'PAUSED' ? button('resume', 'Resume') : button('pause', 'Pause')}
        <button type="button" className="button button-quiet" disabled={run.isPending} onClick={() => dialog.current!.showModal()}>
          Start a new game
        </button>
      </div>
      <p role="status">{run.data && `${DONE[run.data.action]}. Last ball ${run.data.lastSeq}.`}</p>
      {run.error && (
        <p role="alert" className="border-l-2 border-wkt pl-3">
          {run.error.message}
        </p>
      )}
      {/* The browser's own dialog keeps the focus inside, closes on Esc and gives the focus back. */}
      <dialog
        ref={dialog}
        aria-labelledby="reset-title"
        className="m-auto max-w-[min(420px,calc(100%-2rem))] rounded-card border border-line bg-surface p-6 text-text backdrop:bg-bg/80"
      >
        <h3 id="reset-title" className="heading">
          Start a new game?
        </h3>
        <p className="mt-2 text-muted">The current game ends for every fan. Picks on overs that were not bowled become void.</p>
        <form method="dialog" className="mt-6 flex flex-wrap justify-end gap-3">
          <button className="button button-quiet">Keep playing</button>
          <button className="button" onClick={() => run.mutate('reset')}>
            Start a new game
          </button>
        </form>
      </dialog>
    </section>
  );
}

function LiveMetrics() {
  const { data, error, refetch } = useQuery<Metrics, ApiError>({ queryKey: ['metrics'], queryFn: () => api('/metrics'), refetchInterval: 5000 });
  if (error) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  const rows: [string, number | undefined][] = [
    ['Fans connected', data && Object.values(data.connections).reduce((a, b) => a + b, 0)],
    ['Messages sent', data?.messagesSent],
    ['Slow connections closed', data?.slowClientDrops],
    ['Last broadcast, ms', data?.lastBroadcastMs],
  ];
  return (
    <section aria-labelledby="metrics-title">
      <h2 id="metrics-title" className="heading heading-block mb-3">
        Live connections
      </h2>
      <dl className="divide-y divide-line">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between py-2.5">
            <dt>{label}</dt>
            <dd className="figure">{value ?? '–'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Hiding the page from fans is only for clarity: the server checks the role on every admin request. */
export function AdminPage() {
  const role = useAuth((s) => s.session?.user.role);
  if (role !== 'ADMIN') {
    return (
      <main id="main">
        <EmptyState title="This page is for admins">Sign in with an admin account to control the match.</EmptyState>
      </main>
    );
  }
  return (
    <main id="main" className="mx-auto grid w-full max-w-[640px] gap-10 px-4 pb-24 pt-6">
      <h1 className="heading text-[38px]">Match control</h1>
      <Controls />
      <LiveMetrics />
    </main>
  );
}

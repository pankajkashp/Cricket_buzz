import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Lock, Minus, X } from 'lucide-react';
import { useNavigate } from 'react-router';
import { api, type ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import { BUCKETS, resultText, showBucket, streak } from '../lib/picks';
import { keys, useLeaderboard, usePredictions } from '../lib/queries';
import type { Bucket, Prediction } from '../lib/types';
import { useMatch } from '../store/match';
import { ErrorState } from './states';

const HINT: Record<Bucket, string> = { '0-5': 'tight', '6-10': 'steady', '11+': 'big over' };

/** One question: how many runs in the next over? */
export function OpenOver({ matchId }: { matchId: string }) {
  const user = useAuth((s) => s.session?.user);
  const game = useMatch((s) => s.state?.game);
  const queries = useQueryClient();
  const navigate = useNavigate();
  const picks = usePredictions(matchId);
  const key = keys.predictions(matchId, user?.id);

  const submit = useMutation<unknown, ApiError, Prediction, { before: Prediction[] | undefined }>({
    mutationFn: ({ innings, over, bucket }) => api(`/matches/${matchId}/predictions`, { innings, over, bucket }),
    // Show the pick at once; if the server refuses (the over just started), put the old list back.
    onMutate(pick) {
      const before = queries.getQueryData<Prediction[]>(key);
      queries.setQueryData<Prediction[]>(key, [pick, ...(before ?? [])]);
      return { before };
    },
    onError: (_err, _pick, context) => queries.setQueryData(key, context?.before),
    onSettled: () => queries.invalidateQueries({ queryKey: key }),
  });

  const open = game?.predictionWindow;
  if (!game) return <div role="status" aria-label="Loading the next over" className="skeleton h-32" />;
  if (!open) return <p className="text-muted">No over is open right now. The next one opens in a moment.</p>;

  const mine = picks.data?.find((p) => p.gameId === game.id && p.innings === open.innings && p.over === open.over);
  const failedHere = submit.error && submit.variables.over === open.over && submit.variables.innings === open.innings;
  function choose(bucket: Bucket) {
    if (!user) {
      const reason = `Sign in to lock in ${showBucket(bucket)} for over ${open!.over + 1}.`;
      return void navigate('/login', { state: { from: `/match/${matchId}/predict`, reason } });
    }
    if (!game || !open) return;
    submit.mutate({ id: 'new', gameId: game.id, gameNumber: game.number, ...open, bucket, status: 'PENDING', actualRuns: null, points: 0 });
  }

  return (
    <div className="grid gap-3">
      <h3 className="heading">
        Over {open.over + 1}: how many runs?
        {open.innings !== game.currentInnings && <span className="block text-base">Second innings</span>}
      </h3>
      <div role="group" aria-label={`Runs in over ${open.over + 1}`} className="grid grid-cols-3 gap-2">
        {BUCKETS.map((bucket) => (
          <button
            key={bucket}
            type="button"
            className="bucket"
            aria-pressed={mine?.bucket === bucket}
            disabled={Boolean(mine) || (Boolean(user) && picks.isPending)}
            onClick={() => choose(bucket)}
          >
            {showBucket(bucket)}
            <small>{HINT[bucket]}</small>
          </button>
        ))}
      </div>
      <p role="status" className="flex items-center gap-1.5 text-sm text-muted">
        <Lock size={14} aria-hidden className="flex-none" />
        {mine
          ? `Locked in: ${showBucket(mine.bucket)} for over ${open.over + 1}.`
          : `Locks when ${open.over}.1 is bowled. Exact is 10 points, one step off is 3.`}
      </p>
      {failedHere && !mine && (
        <p role="alert" className="border-l-2 border-wkt pl-3">
          {submit.error.message}
        </p>
      )}
    </div>
  );
}

const MARK = { exact: <Check size={18} aria-hidden />, close: <Minus size={18} aria-hidden />, none: <X size={18} aria-hidden /> };

export function PickList({ picks, showGame = false }: { picks: Prediction[]; showGame?: boolean }) {
  return (
    <ul className="divide-y divide-line">
      {picks.map((p) => {
        const settled = p.status === 'SCORED';
        return (
          <li key={`${p.gameId}-${p.innings}-${p.over}`} className="grid grid-cols-[20px_1fr_auto] items-center gap-2 py-2.5">
            <span className={settled && p.points > 0 ? 'text-live' : 'text-muted'}>
              {settled && MARK[p.points === 10 ? 'exact' : p.points > 0 ? 'close' : 'none']}
            </span>
            <span>
              Over {p.over + 1}, {showBucket(p.bucket)}
              <span className="block text-sm text-muted">
                {showGame && `Game ${p.gameNumber}, innings ${p.innings}. `}
                {resultText(p)}
              </span>
            </span>
            <span className="figure">{settled ? `+${p.points}` : '–'}</span>
          </li>
        );
      })}
    </ul>
  );
}

function YourPicks({ matchId }: { matchId: string }) {
  const { data, error, refetch } = usePredictions(matchId);
  const me = useLeaderboard(matchId).data?.me;
  if (error) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  if (!data) return <div role="status" aria-label="Loading your picks" className="skeleton h-24" />;
  return (
    <>
      {me && (
        <p className="text-sm text-muted">
          {me.points} points, {me.accuracy}% exact, {streak(data)} in a row
        </p>
      )}
      {data.length === 0 ? <p className="py-3 text-muted">No picks yet. Call the next over above.</p> : <PickList picks={data.slice(0, 6)} />}
    </>
  );
}

function LeaderboardTable({ matchId }: { matchId: string }) {
  const userId = useAuth((s) => s.session?.user.id);
  const { data, error, refetch } = useLeaderboard(matchId);
  if (error && !data) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  if (!data) return <div role="status" aria-label="Loading the leaderboard" className="skeleton h-40" />;
  if (data.leaderboard.length === 0) return <p className="py-3 text-muted">Nobody has scored yet. The first settled pick leads the board.</p>;
  const { leaderboard, me } = data;
  const rows = me && me.rank > leaderboard.length ? [...leaderboard, me] : leaderboard;
  return (
    <table className="score-table">
      <thead>
        <tr>
          <th scope="col">Fan</th>
          <th scope="col">Exact</th>
          <th scope="col">Points</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const mine = r.userId === userId;
          return (
            <tr key={r.userId} className={mine ? 'bg-raise font-bold' : ''}>
              <th scope="row">
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="w-6 flex-none font-display font-bold tabular-nums text-muted">{r.rank}</span>
                  <span className="truncate">
                    {r.name}
                    {mine && ' (you)'}
                  </span>
                </span>
              </th>
              <td>{r.exact}</td>
              <td>{r.points}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function PredictPanel({ matchId }: { matchId: string }) {
  const signedIn = useAuth((s) => s.session !== null);
  return (
    <div className="grid gap-6">
      <section aria-labelledby="predict-title" className="grid gap-3 rounded-card bg-surface p-4">
        <h2 id="predict-title" className="label">
          Predict the next over
        </h2>
        <OpenOver matchId={matchId} />
      </section>
      {signedIn && (
        <section aria-labelledby="picks-title">
          <h2 id="picks-title" className="heading heading-block">
            Your picks
          </h2>
          <YourPicks matchId={matchId} />
        </section>
      )}
      <section aria-labelledby="board-title">
        <h2 id="board-title" className="heading heading-block mb-3">
          Leaderboard
        </h2>
        <LeaderboardTable matchId={matchId} />
      </section>
    </div>
  );
}

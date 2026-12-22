import { ballLabel } from '../../../server/src/cricket/scorecard';
import type { BallDTO } from '../lib/types';
import { useMatch } from '../store/match';
import { BallChip } from './BallChip';
import { EmptyState } from './states';

const labelOf = (b: BallDTO) =>
  ballLabel({ batRuns: b.batRuns, extraType: b.extra?.type ?? null, extraRuns: b.extra?.runs ?? 0, isWicket: b.wicket !== null });

function FeedRow({ ball, text }: { ball: BallDTO; text: string | undefined }) {
  const label = labelOf(ball);
  const names = `${ball.bowler.name} to ${ball.striker.name}`;
  const rule = ball.wicket ? 'border-l-wkt' : ball.batRuns === 6 ? 'border-l-six' : ball.batRuns === 4 ? 'border-l-four' : 'border-l-transparent';
  return (
    <li className={`drop-in grid grid-cols-[40px_32px_1fr] items-start gap-3 border-l-2 py-3 pl-2 ${rule}`}>
      <span className="pt-1.5 font-display font-bold tabular-nums text-muted">
        {ball.over}.{ball.ballInOver}
      </span>
      <BallChip label={label} small />
      <div className="min-w-0 pt-1">
        {ball.wicket && <span className="tag slant mb-1 bg-wkt">WICKET</span>}
        {ball.batRuns === 6 && <span className="tag slant mb-1 bg-six">SIX</span>}
        {/* The factual lines already start with the two names; the AI lines do not. */}
        {!text?.startsWith(names) && <p className="text-sm text-muted">{names}</p>}
        {/* The ball is shown at once; its commentary follows a few seconds later. */}
        {text ? <p className="appear">{text}</p> : <p className="skeleton mt-1 h-4 w-4/5" aria-label="Commentary is on its way" />}
      </div>
    </li>
  );
}

export function Feed() {
  const balls = useMatch((s) => s.balls);
  const commentary = useMatch((s) => s.commentary);
  if (balls.length === 0) return <EmptyState title="No ball bowled yet">The first one appears here by itself.</EmptyState>;

  const overRuns = new Map<string, number>();
  const overKey = (b: BallDTO) => `${b.gameId}-${b.innings}-${b.over}`;
  for (const b of balls) overRuns.set(overKey(b), (overRuns.get(overKey(b)) ?? 0) + b.totalRuns);
  const firstShown = overKey(balls[0]!); // this over may have started before the first ball we loaded

  return (
    <ol className="divide-y divide-line">
      {balls.toReversed().flatMap((ball) => [
        ...(ball.events.overEnd && overKey(ball) !== firstShown
          ? [
              <li key={`end-${ball.seq}`} className="label flex items-center justify-between bg-raise px-3 py-2">
                <span>End of over {ball.over + 1}</span>
                <span className="text-text">
                  {overRuns.get(overKey(ball))} runs, {ball.score.runs}-{ball.score.wickets}
                </span>
              </li>,
            ]
          : []),
        <FeedRow key={ball.seq} ball={ball} text={commentary[ball.seq]} />,
      ])}
    </ol>
  );
}

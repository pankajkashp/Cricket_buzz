import { ArrowUp, ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { finishedOvers, type Over } from '../lib/overs';
import { useSummaries } from '../lib/queries';
import type { BallDTO } from '../lib/types';
import { useMatch } from '../store/match';
import { BallChip, labelOf } from './BallChip';
import { EmptyState } from './states';
import { SummaryCard } from './SummaryCard';
import { ShareScore } from './ShareScore';
import { SwingChart } from './SwingChart';
import { WicketAlerts } from './WicketAlerts';

function FeedRow({ ball, text }: { ball: BallDTO; text: string | undefined }) {
  const label = labelOf(ball);
  const names = `${ball.bowler.name} to ${ball.striker.name}`;
  const rule = ball.wicket ? 'border-l-wkt' : ball.batRuns === 6 ? 'border-l-six' : ball.batRuns === 4 ? 'border-l-four' : 'border-l-transparent';
  return (
    <li className={`drop-in grid grid-cols-[40px_32px_1fr] items-start gap-3 border-l-2 py-3 pl-2 ${rule}`}>
      <span className="pt-1.5 font-display font-bold tabular-nums text-muted">
        {ball.over}.{ball.ballInOver}
      </span>
      <BallChip label={label} size="small" />
      <div className="min-w-0 pt-1">
        {ball.wicket && <span className="tag slant mb-1 bg-wkt">WICKET</span>}
        {ball.batRuns === 6 && <span className="tag slant mb-1 bg-six">SIX</span>}
        {/* The factual lines already start with the two names; the AI lines do not. */}
        {!text?.startsWith(names) && <p className="text-sm text-muted">{names}</p>}
        {/* The ball is shown at once; its commentary follows a few seconds later. */}
        {text ? (
          <p className="appear">{text}</p>
        ) : (
          <p className="skeleton mt-1 h-4 w-4/5">
            <span className="sr-only">Commentary is on its way</span>
          </p>
        )}
      </div>
    </li>
  );
}

/** While the top of the feed is out of sight: how many balls came in since, as a button back to the top. */
function NewBalls({ lastSeq }: { lastSeq: number }) {
  const top = useRef<HTMLDivElement>(null);
  const latest = useRef(lastSeq);
  latest.current = lastSeq;
  const [leftAt, setLeftAt] = useState<number | null>(null); // the last ball the fan saw, null = the top is visible

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      setLeftAt(entry!.isIntersecting || entry!.boundingClientRect.top > 0 ? null : latest.current);
    });
    observer.observe(top.current!);
    return () => observer.disconnect();
  }, []);

  const count = leftAt === null ? 0 : lastSeq - leftAt;
  return (
    <div ref={top}>
      {count > 0 && (
        <button type="button" className="button fixed inset-x-0 bottom-20 z-10 mx-auto w-fit lg:bottom-6" onClick={() => window.scrollTo({ top: 0 })}>
          {count === 1 ? '1 new ball' : `${count} new balls`}
          <ArrowUp size={18} aria-hidden />
        </button>
      )}
    </div>
  );
}

/** One finished over in one line; a tap opens its balls with their commentary. */
function OverRow({ over }: { over: Over }) {
  const commentary = useMatch((s) => s.commentary);
  const [open, setOpen] = useState(false);
  const { score } = over.balls.at(-1)!;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="grid min-h-14 w-full grid-cols-[28px_1fr_auto_18px] items-center gap-3 py-2 text-left"
      >
        <span className="figure">
          <span className="sr-only">Over </span>
          {over.over + 1}
        </span>
        <span className="flex flex-wrap gap-1">
          {over.balls.map((b) => (
            <BallChip key={b.seq} label={labelOf(b)} size="tiny" />
          ))}
        </span>
        <span className="text-right leading-tight">
          <span className="font-display text-lg font-extrabold tabular-nums">{over.runs}</span>
          <span className="block text-[13px] tabular-nums text-muted">
            {score.runs}-{score.wickets}
          </span>
        </span>
        <ChevronDown size={18} aria-hidden className={open ? 'rotate-180 text-muted' : 'text-muted'} />
      </button>
      {open && (
        <ol className="divide-y divide-line border-t border-line bg-surface">
          {over.balls.toReversed().map((b) => (
            <FeedRow key={b.seq} ball={b} text={commentary[b.seq]} />
          ))}
        </ol>
      )}
    </li>
  );
}

const LATEST = 5;

export function Feed({ matchId }: { matchId: string }) {
  const balls = useMatch((s) => s.balls);
  const commentary = useMatch((s) => s.commentary);
  const teams = useMatch((s) => s.state?.game);
  const loading = useMatch((s) => s.connection === 'connecting');
  const latestSummary = useSummaries(matchId).data?.[0];
  if (balls.length === 0) {
    if (loading) return <div role="status" aria-label="Loading the balls" className="skeleton h-96" />;
    // "teams" is there: a score from an earlier visit is on the screen, but the balls are not stored on this device.
    if (teams) return <EmptyState title="The balls need a connection">They load by themselves when you are back online.</EmptyState>;
    return <EmptyState title="No ball bowled yet">The first one appears here by itself.</EmptyState>;
  }
  const overs = finishedOvers(balls);
  const batting = (innings: number) => teams?.teams.find((t) => t.id === teams.innings[innings - 1]?.battingTeamId)?.name;

  return (
    <section aria-labelledby="feed-title">
      <h2 id="feed-title" className="heading heading-block mb-2 lg:sr-only">
        Ball by ball
      </h2>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <WicketAlerts />
        </div>
        <ShareScore matchId={matchId} />
      </div>
      <NewBalls lastSeq={balls.at(-1)!.seq} />
      <ol className="divide-y divide-line">
        {balls
          .slice(-LATEST)
          .reverse()
          .map((ball) => (
            <FeedRow key={ball.seq} ball={ball} text={commentary[ball.seq]} />
          ))}
      </ol>
      <div className="mt-6">
        <SwingChart matchId={matchId} />
      </div>
      {latestSummary && (
        <div className="mt-6">
          <SummaryCard item={latestSummary} />
        </div>
      )}
      {[2, 1].map((innings) => {
        const rows = overs.filter((o) => o.innings === innings);
        return (
          rows.length > 0 && (
            <section key={innings} aria-label={`Overs of innings ${innings}`} className="mt-6">
              <h3 className="heading heading-block mb-1">{batting(innings)}, over by over</h3>
              <ol className="divide-y divide-line">
                {rows.map((o) => (
                  <OverRow key={o.key} over={o} />
                ))}
              </ol>
            </section>
          )
        );
      })}
    </section>
  );
}

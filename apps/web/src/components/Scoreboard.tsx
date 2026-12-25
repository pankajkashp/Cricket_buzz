import { useEffect, useRef, useState } from 'react';
import type { Connection } from '../lib/matchSocket';
import type { Innings, MatchState } from '../lib/types';
import { useMatch } from '../store/match';
import { BallChip } from './BallChip';
import { LiveTag } from './LiveTag';
import { Pitch } from './Pitch';
import { OverStrip } from './OverStrip';
import { RollingNumber } from './RollingNumber';
import { WinBar } from './WinBar';

const BALLS_PER_INNINGS = 120;

function Figure({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="border-r border-line px-3 py-2 last:border-r-0">
      <dt className="label">{label}</dt>
      <dd className={`figure ${strong ? 'text-live' : ''}`}>{value}</dd>
    </div>
  );
}

function Ticker({ inn }: { inn: Innings }) {
  const chasing = inn.target !== null;
  return (
    <dl className="grid grid-cols-3 border-t border-line">
      <Figure label="Run rate" value={inn.runRate.toFixed(2)} />
      {chasing ? (
        <>
          <Figure label="Req. rate" value={inn.rrr?.toFixed(2) ?? '–'} />
          <Figure label="To win" value={inn.complete ? '–' : `${inn.required} off ${BALLS_PER_INNINGS - inn.legalBalls}`} strong />
        </>
      ) : (
        <>
          <Figure label="Partnership" value={`${inn.partnership.runs} (${inn.partnership.balls})`} />
          <Figure label="Extras" value={String(inn.extras.wides + inn.extras.noBalls + inn.extras.byes + inn.extras.legByes)} />
        </>
      )}
    </dl>
  );
}

function AtTheCrease({ inn }: { inn: Innings }) {
  const bowler = inn.bowling.find((b) => b.current);
  return (
    <ul className="grid gap-1 border-t border-line px-3 py-2.5 text-sm">
      {inn.batting
        .filter((b) => b.atCrease)
        .map((b) => (
          <li key={b.id} className="flex items-baseline justify-between gap-2">
            <span className={`flex min-w-0 items-center gap-2 ${b.onStrike ? 'font-bold' : ''}`}>
              <span aria-hidden className={`slant h-3.5 w-1.5 flex-none [--cut:2px] ${b.onStrike ? 'bg-live' : ''}`} />
              <span className="truncate">{b.name}</span>
              {b.onStrike && <span className="sr-only">(on strike)</span>}
            </span>
            <span className="font-display text-base font-bold tabular-nums">
              {b.runs} <span className="font-sans text-[13px] font-normal text-muted">({b.balls})</span>
            </span>
          </li>
        ))}
      {/* Between two overs nobody is bowling. The line stays, so the page does not jump. */}
      {!bowler && <li className="pl-3.5 text-muted">Next bowler coming on</li>}
      {bowler && (
        <li className="flex items-baseline justify-between gap-2 text-muted">
          <span className="truncate pl-3.5">{bowler.name}, bowling</span>
          <span className="font-display text-base font-bold tabular-nums">
            {bowler.wickets}/{bowler.runs} <span className="font-sans text-[13px] font-normal">({bowler.overs})</span>
          </span>
        </li>
      )}
    </ul>
  );
}

/** The innings to show: the one being played, or the last one when the game is over. */
export function shownInnings(state: MatchState) {
  const game = state.game!;
  const started = game.innings.filter((i) => i.legalBalls > 0 || i.number === 1);
  const inn = started.at(-1)!;
  return { game, inn, team: game.teams.find((t) => t.id === inn.battingTeamId)! };
}

/** "Rao to Desai" while the match runs; null when no ball is coming (paused, offline, game over). */
export function nextBall(state: MatchState, connection: Connection): string | null {
  const { game, inn } = shownInnings(state);
  if (connection !== 'live' || state.status !== 'LIVE' || game.result || inn.complete) return null;
  const batter = inn.batting.find((b) => b.onStrike)?.name;
  const bowler = inn.bowling.find((b) => b.current)?.name;
  return bowler && batter ? `${bowler} to ${batter}` : 'New over';
}

/** One line, 64 px: for the phone tabs that need the room, and while the feed is scrolled. */
export function CompactScore({ state }: { state: MatchState }) {
  const { game, inn, team } = shownInnings(state);
  return (
    <section aria-label="Score" className="sticky top-0 z-20 -mx-3 flex h-16 items-center gap-3 border-b border-line bg-surface px-4">
      <p className="whitespace-nowrap font-display text-[26px] font-extrabold italic leading-none tabular-nums">
        {team.shortName} {inn.runs}-{inn.wickets}
      </p>
      <p className="font-display font-bold tabular-nums text-muted">{inn.overs}</p>
      {/* The smallest phones have room for the last three balls only. */}
      <div className="ml-auto flex gap-1 max-[359px]:[&>*:nth-last-child(n+4)]:hidden">
        {game.thisOver?.balls.slice(-5).map((b) => (
          <BallChip key={b.seq} label={b.label} size="small" />
        ))}
      </div>
    </section>
  );
}

export function Scoreboard({ state }: { state: MatchState }) {
  const connection = useMatch((s) => s.connection);
  const last = useMatch((s) => s.balls.at(-1));
  const card = useRef<HTMLElement>(null);
  const [scrolledAway, setScrolledAway] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setScrolledAway(!entry!.isIntersecting && entry!.boundingClientRect.top < 0));
    observer.observe(card.current!);
    return () => observer.disconnect();
  }, []);

  const { game, inn, team } = shownInnings(state);
  const other = game.teams.find((t) => t.id !== team.id)!;
  const score = `${inn.runs}-${inn.wickets}`;
  const bowler = inn.bowling.find((b) => b.current)?.name;

  return (
    <>
      <section ref={card} aria-label="Score" className="overflow-hidden rounded-card bg-surface">
        <h1 className="sr-only">
          {team.name} against {other.name}
        </h1>
        <div className="on-team flex items-stretch" style={{ background: team.colour }}>
          <div className="slant-end grid content-center bg-black/25 py-3 pl-3.5 pr-6">
            <span className="font-display text-[26px] font-extrabold italic leading-none">{team.shortName}</span>
            <span className="text-[13px] leading-tight">v {other.shortName}</span>
          </div>
          {/* On a narrow phone the overs may go under the score, but "121-3" itself never breaks. */}
          <p className="flex flex-1 flex-wrap items-baseline gap-x-2.5 px-2 pb-1 pt-1.5">
            <span className="sr-only">
              {inn.runs} for {inn.wickets} after {inn.overs} overs
            </span>
            <span className="score relative whitespace-nowrap">
              <RollingNumber value={score} />
              {last?.wicket && last.seq === state.lastSeq && <span key={last.seq} aria-hidden className="wicket-sweep" />}
            </span>
            <span aria-hidden className="font-display text-lg font-bold tabular-nums">
              {inn.overs}
            </span>
          </p>
          <div className="mr-3 self-center">
            <LiveTag connection={connection} status={state.status} />
          </div>
        </div>
        {game.result ? (
          <p className="border-t border-line px-3 py-3 font-semibold">{game.result}. The next game starts in a moment.</p>
        ) : (
          <>
            <WinBar game={game} />
            <Ticker inn={inn} />
            <AtTheCrease inn={inn} />
          </>
        )}
        <Pitch ball={last} next={nextBall(state, connection)} />
        <OverStrip over={game.thisOver} bowler={bowler} />
      </section>

      {/* Phone only: a small copy that stays on screen while the feed scrolls. Screen readers have the card above. */}
      {scrolledAway && (
        <div aria-hidden className="appear fixed inset-x-0 top-0 z-20 px-3 lg:hidden">
          <CompactScore state={state} />
        </div>
      )}
    </>
  );
}

export function ScoreboardSkeleton() {
  return (
    <div role="status" aria-label="Loading the score" className="grid gap-3 rounded-card bg-surface p-3">
      <div className="flex gap-4">
        <div className="skeleton h-16 w-24" />
        <div className="skeleton h-16 flex-1" />
      </div>
      <div className="skeleton h-12" />
      <div className="skeleton h-16" />
      <div className="skeleton h-20" />
    </div>
  );
}

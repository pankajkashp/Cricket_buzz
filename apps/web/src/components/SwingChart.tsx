import { useState, type PointerEvent } from 'react';
import { useSwing } from '../lib/queries';
import { overOf, percents, sidesOf, swingLine } from '../lib/swing';
import type { Game, Moment, SwingPoint } from '../lib/types';
import { useMatch } from '../store/match';
import { ErrorState } from './states';

const OVERS = 40;
const HEIGHT = 100; // the drawing is 40 wide and 100 high, and is stretched to the size on the screen

/** The first side wins at the top, the second at the bottom. */
const y = (p: SwingPoint) => (1 - p.firstSideWins) * HEIGHT;

function Lines({ points, game }: { points: SwingPoint[]; game: Game }) {
  const [first, second] = sidesOf(game);
  const line = `M0 50${points.map((p) => `L${overOf(p).toFixed(2)} ${y(p).toFixed(1)}`).join('')}`;
  const area = `${line}L${overOf(points.at(-1)!).toFixed(2)} 50Z`;
  return (
    <svg viewBox={`0 0 ${OVERS} ${HEIGHT}`} preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
      {/* The same shape twice: the upper half shows it in one team's colour, the lower half in the other's. */}
      <clipPath id="swing-upper">
        <rect width={OVERS} height={HEIGHT / 2} />
      </clipPath>
      <clipPath id="swing-lower">
        <rect y={HEIGHT / 2} width={OVERS} height={HEIGHT / 2} />
      </clipPath>
      <path d={area} fill={first.colour} clipPath="url(#swing-upper)" />
      <path d={area} fill={second.colour} clipPath="url(#swing-lower)" />
      <path d={`M0 50H${OVERS}M20 0V${HEIGHT}`} stroke="var(--line)" vectorEffect="non-scaling-stroke" />
      <path d={line} fill="none" stroke="var(--text)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function MomentRow({ moment, game, number }: { moment: Moment; game: Game; number: number }) {
  const [first, second] = sidesOf(game);
  const side = moment.change > 0 ? first : second;
  return (
    <li className="grid grid-cols-[28px_1fr_auto] items-start gap-3 py-3">
      <span aria-hidden className="swing-mark">
        {number}
      </span>
      <span>
        <span className="font-display font-bold tabular-nums text-muted">
          Innings {moment.innings}, {moment.over}
        </span>
        <span className="block">{moment.text}</span>
      </span>
      <span className="border-l-[3px] pl-2 text-right font-display font-extrabold leading-tight" style={{ borderColor: side.colour }}>
        <span className="block text-[22px] tabular-nums">+{Math.round(Math.abs(moment.change) * 100)}%</span>
        {side.shortName}
      </span>
    </li>
  );
}

/** The whole match in one picture: who was ahead after every ball, and the 3 balls that changed it most. `wide` = the two side by side on a laptop. */
export function SwingChart({ matchId, wide = false }: { matchId: string; wide?: boolean }) {
  const { data, error, refetch } = useSwing(matchId);
  const game = useMatch((s) => s.state?.game);
  const balls = useMatch((s) => s.balls);
  const [touched, setTouched] = useState<number | null>(null); // the over under the finger or the mouse

  if (error && !data) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  if (!game || !data) return <div role="status" aria-label="Loading how the match swung" className="skeleton h-80" />;
  const points = swingLine(data, balls, game.id);
  if (points.length === 0) return null;

  const [first, second] = sidesOf(game);
  const moments = data.gameId === game.id ? data.moments : [];
  const shown = touched === null ? points.at(-1)! : points.reduce((best, p) => (Math.abs(overOf(p) - touched) < Math.abs(overOf(best) - touched) ? p : best));
  const [a, b] = percents(shown.firstSideWins);
  const at = (p: SwingPoint) => ({ left: `${(overOf(p) / OVERS) * 100}%`, top: `${y(p)}%` });
  const onPointer = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setTouched(((event.clientX - box.left) / box.width) * OVERS);
  };

  return (
    <section aria-labelledby="swing-title" className={`grid gap-x-12 gap-y-4 ${wide ? 'lg:grid-cols-2' : ''}`}>
      <div>
        <h2 id="swing-title" className="heading heading-block">
          How the match swung
        </h2>
        <p className="mt-3 flex flex-wrap justify-between gap-x-4 tabular-nums">
          <span className="text-muted">
            {touched === null ? 'Now' : `Innings ${shown.innings}, after ${Math.floor(shown.legalBalls / 6)}.${shown.legalBalls % 6}`}
          </span>
          <span className="font-semibold">
            {first.shortName} {a}%, {second.shortName} {b}%
          </span>
        </p>
        <div className="mt-2 grid grid-cols-[44px_1fr] gap-x-2">
          <div aria-hidden className="grid content-between py-1 font-display font-extrabold">
            <span>{first.shortName}</span>
            <span className="text-[13px] text-muted">50%</span>
            <span>{second.shortName}</span>
          </div>
          <div className="relative h-52 touch-pan-y bg-surface" onPointerMove={onPointer} onPointerDown={onPointer} onPointerLeave={() => setTouched(null)}>
            <Lines points={points} game={game} />
            {touched !== null && <span aria-hidden className="absolute inset-y-0 w-px bg-muted" style={{ left: at(shown).left }} />}
            {moments.map((m, i) => {
              const point = points.find((p) => p.seq === m.seq);
              return (
                point && (
                  <span key={m.seq} aria-hidden className="swing-mark absolute -translate-1/2" style={at(point)}>
                    {i + 1}
                  </span>
                )
              );
            })}
          </div>
          <div aria-hidden className="col-start-2 mt-1 grid grid-cols-2 text-sm text-muted">
            <span>{first.shortName} bat</span>
            <span>{second.shortName} bat</span>
          </div>
        </div>
      </div>
      {moments.length > 0 && (
        <div>
          <h3 className="font-semibold">The balls that changed it most</h3>
          <ol className="divide-y divide-line">
            {moments.map((m, i) => (
              <MomentRow key={m.seq} moment={m} game={game} number={i + 1} />
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

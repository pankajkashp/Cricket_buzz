import type { ThisOver } from '../lib/types';
import { BallChip, describeBall } from './BallChip';

/** The signature of the app: every delivery of the current over, and empty places for the ones still to come. */
export function OverStrip({ over, bowler }: { over: ThisOver | null; bowler: string | undefined }) {
  const balls = over?.balls ?? [];
  const legal = balls.filter((b) => !b.label.endsWith('wd') && !b.label.startsWith('nb')).length;
  const toCome = Math.max(0, 6 - legal);
  const title = over ? `Over ${over.over + 1}` : 'First over';
  return (
    <section aria-label="This over" className="bg-raise p-3">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="label">
          {title}
          {bowler && <span className="text-text"> {bowler}</span>}
        </h2>
        <span className="font-display text-lg font-extrabold leading-none tabular-nums">
          {over?.runs ?? 0} <span className="label">{over?.runs === 1 ? 'run' : 'runs'}</span>
        </span>
      </div>
      <div
        role="img"
        aria-label={`${title}: ${balls.map((b) => describeBall(b.label)).join(', ') || 'no ball bowled yet'}`}
        className="flex flex-wrap gap-2"
      >
        {balls.map((b, i) => (
          <BallChip key={b.seq} label={b.label} fresh={i === balls.length - 1} />
        ))}
        {Array.from({ length: toCome }, (_, i) => (
          <span key={`next-${i}`} className="chip chip-next" aria-hidden />
        ))}
      </div>
    </section>
  );
}

import type { BallDTO } from '../lib/types';
import { describeBall, labelOf } from './BallChip';

function Stumps({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 20 30" className={className} aria-hidden>
      <path d="M4 4v26M10 4v26M16 4v26M3 3h6M11 3h6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Which way the ball leaves the bat (see .pitch-hit in index.css). */
function shot(ball: BallDTO): string {
  if (ball.wicket) return 'hit-wicket';
  if (ball.batRuns === 6) return 'hit-six';
  if (ball.batRuns === 4) return 'hit-four';
  return ball.totalRuns > 0 ? 'hit-run' : 'hit-none';
}

const COLOUR: Record<string, string> = { 'hit-wicket': 'bg-wkt', 'hit-six': 'bg-six', 'hit-four': 'bg-amber text-ink' };

/**
 * The 22 yards from the side. A ball that arrives is played (first second: the shot and its result); then the bowler
 * runs in with the next one, which reaches the bat about when the server sends it. Only a picture between two balls:
 * the score never waits for it. The `key` restarts the animation for every ball.
 */
export function Pitch({ ball, next }: { ball: BallDTO | undefined; next: string | null }) {
  const played = ball && shot(ball);
  const result = ball && describeBall(labelOf(ball));
  return (
    <div className="pitch" aria-hidden>
      <Stumps className="pitch-stumps left-3" />
      <Stumps key={`stumps-${ball?.seq}`} className={`pitch-stumps right-3 ${played === 'hit-wicket' ? 'pitch-bowled' : ''}`} />
      {ball && played && (
        <div key={ball.seq}>
          <span className={`pitch-ball pitch-hit ${played}`} />
          <span className="pitch-text pitch-result">
            <span className={COLOUR[played] ? `tag slant uppercase ${COLOUR[played]}` : 'figure inline-block text-lg first-letter:uppercase'}>
              {result}
            </span>
          </span>
          {next && (
            <>
              <span className="pitch-text pitch-next">{next}</span>
              <span className="pitch-ball pitch-delivery" />
            </>
          )}
        </div>
      )}
    </div>
  );
}

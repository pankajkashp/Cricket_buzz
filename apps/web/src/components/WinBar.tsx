import { percents, sidesOf } from '../lib/swing';
import type { Game } from '../lib/types';

/**
 * Who is ahead, in one bar with the colours of the two teams. Our server calculates it from the score (winChance.ts).
 * `onTeam` = the bar lies on a team colour, so it gets a white edge to stand out from it.
 */
export function WinBar({ game, onTeam = false }: { game: Game; onTeam?: boolean }) {
  const [first, second] = sidesOf(game);
  const [a, b] = percents(game.firstSideWins);
  return (
    <div className={onTeam ? '' : 'border-t border-line px-3 py-2.5'}>
      <p className="mb-1.5 flex items-baseline justify-between gap-2 font-display text-lg font-extrabold leading-none tabular-nums">
        <span>
          {first.shortName} {a}%
        </span>
        <span className={`label ${onTeam ? 'text-white' : ''}`}>Chance to win</span>
        <span>
          {b}% {second.shortName}
        </span>
      </p>
      <div aria-hidden className={`flex gap-0.5 ${onTeam ? 'h-4 bg-white p-0.5' : 'h-2.5'}`}>
        <span className="win-side" style={{ width: `${a}%`, background: first.colour }} />
        <span className="flex-1" style={{ background: second.colour }} />
      </div>
    </div>
  );
}

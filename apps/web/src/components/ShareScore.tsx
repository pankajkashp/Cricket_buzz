import { Share2 } from 'lucide-react';
import { percents, sidesOf } from '../lib/swing';
import type { Game } from '../lib/types';
import { useMatch } from '../store/match';
import { showToast } from '../store/toast';

/** "Mumbai Tides 121-3 (14.2) v Hyderabad Comets. Chance to win: MUM 63%, HYD 37%." */
export function shareText(game: Game): string {
  const inn = game.innings.filter((i) => i.legalBalls > 0 || i.number === 1).at(-1)!;
  const team = game.teams.find((t) => t.id === inn.battingTeamId)!;
  const other = game.teams.find((t) => t.id !== team.id)!;
  const score = `${team.name} ${inn.runs}-${inn.wickets} (${inn.overs}) v ${other.name}.`;
  if (game.result) return `${score} ${game.result}.`;
  const [first, second] = sidesOf(game);
  const [a, b] = percents(game.firstSideWins);
  return `${score} Chance to win: ${first.shortName} ${a}%, ${second.shortName} ${b}%.`;
}

/** Opens the phone's own share sheet. A browser without one gets the text on the clipboard. */
export function ShareScore({ matchId }: { matchId: string }) {
  const game = useMatch((s) => s.state?.game);
  if (!game) return null;
  async function share() {
    const text = shareText(game!);
    const url = `${location.origin}/match/${matchId}`;
    try {
      if (navigator.share) await navigator.share({ text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        showToast('Score copied. Paste it in any chat.');
      }
    } catch (err) {
      // Closing the share sheet is not an error.
      if ((err as Error).name !== 'AbortError') showToast('The score could not be shared.');
    }
  }
  return (
    <button type="button" onClick={() => void share()} className="button button-quiet px-4">
      <Share2 size={18} aria-hidden />
      {/* The smallest phones have room for the icon only. */}
      <span className="max-[359px]:sr-only">Share</span>
    </button>
  );
}

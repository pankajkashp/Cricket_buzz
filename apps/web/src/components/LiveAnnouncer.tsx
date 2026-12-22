import { useMatch } from '../store/match';

/** For screen readers: only wickets, boundaries and the end of an over. Every ball would be noise. */
export function LiveAnnouncer() {
  const ball = useMatch((s) => (s.connection === 'live' ? s.balls.at(-1) : undefined));
  let text = '';
  if (ball) {
    const score = `${ball.score.runs} for ${ball.score.wickets}`;
    if (ball.wicket) text = `Wicket. ${ball.wicket.playerOut.name} is out. ${score}.`;
    else if (ball.batRuns === 6) text = `Six by ${ball.striker.name}. ${score}.`;
    else if (ball.batRuns === 4) text = `Four by ${ball.striker.name}. ${score}.`;
    if (ball.result) text += ` ${ball.result}.`;
    else if (ball.events.overEnd) text += ` End of over ${ball.over + 1}. ${score}.`;
  }
  return (
    <p aria-live="polite" className="sr-only">
      {text}
    </p>
  );
}

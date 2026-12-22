import { useMatch } from '../store/match';

const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Says plainly when the score on screen may be old, and when it is current again. */
export function ConnectionBar() {
  const { connection, updatedAt, caughtUp } = useMatch();
  const from = updatedAt ? ` Last known score from ${time(updatedAt)}.` : '';
  let text = '';
  if (connection === 'offline') text = `You are offline.${from} You can predict, chat and ask again when you are back.`;
  else if (connection === 'reconnecting') text = `Reconnecting.${from}`;
  else if (caughtUp !== null)
    text = caughtUp === 0 ? 'Back live. You missed nothing.' : `Back live. Caught up ${caughtUp} ${caughtUp === 1 ? 'ball' : 'balls'}.`;
  return (
    <div role="status" className="empty:-mt-3 lg:empty:-mt-4">
      {text && <p className={`appear border-l-2 bg-surface px-3 py-2 text-sm ${connection === 'live' ? 'border-live' : 'border-extra'}`}>{text}</p>}
    </div>
  );
}

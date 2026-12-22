import type { Connection } from '../lib/matchSocket';
import type { MatchState } from '../lib/types';

/** Green only while the socket really is live: this tag never lies. */
export function LiveTag({ connection, status }: { connection: Connection; status: MatchState['status'] }) {
  const live = connection === 'live' && status === 'LIVE';
  const text = connection !== 'live' ? 'Not live' : status === 'PAUSED' ? 'Paused' : 'Live';
  return (
    <span className={`tag slant inline-flex items-center gap-1.5 uppercase ${live ? 'bg-live' : 'bg-muted text-bg'}`}>
      {live && <span className="breathe size-1.5 rounded-full bg-on-fill" aria-hidden />}
      {text}
    </span>
  );
}

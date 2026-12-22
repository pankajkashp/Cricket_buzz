import { ballLabel } from '../../../server/src/cricket/scorecard';
import type { BallDTO } from '../lib/types';

export const labelOf = (b: BallDTO) =>
  ballLabel({ batRuns: b.batRuns, extraType: b.extra?.type ?? null, extraRuns: b.extra?.runs ?? 0, isWicket: b.wicket !== null });

/** "0", "3", "4", "6", "W", "1wd", "nb4", "2lb", "1b": the labels the server uses for a delivery. */
export function describeBall(label: string): string {
  if (label === 'W') return 'wicket';
  if (label === '0') return 'dot ball';
  if (label === '4') return 'four';
  if (label === '6') return 'six';
  if (label.endsWith('wd')) return label === '1wd' ? 'wide' : `${parseInt(label)} wides`;
  if (label.startsWith('nb')) return label === 'nb' ? 'no-ball' : `no-ball and ${label.slice(2)}`;
  if (/^[123]$/.test(label)) return label === '1' ? '1 run' : `${label} runs`;
  if (label.endsWith('lb')) return label === '1lb' ? 'leg bye' : `${parseInt(label)} leg byes`;
  if (label.endsWith('b')) return label === '1b' ? 'bye' : `${parseInt(label)} byes`;
  return label;
}

const LOOK: Record<string, string> = { '0': 'chip-dot', '4': 'chip-four', '6': 'chip-six', W: 'chip-wicket' };

/** A dot ball: nothing happened, so we show just the cricket ball with its seam. */
function Seam() {
  return (
    <svg viewBox="0 0 24 24" className="size-full" aria-hidden>
      <path
        d="M9 1.5q5 10.5 0 21M13 1.5q5 10.5 0 21"
        transform="rotate(24 12 12)"
        fill="none"
        stroke="var(--muted)"
        strokeWidth="1.6"
        strokeDasharray="1.8 1.5"
      />
    </svg>
  );
}

/** One delivery. Colour is never the only sign: every chip also has its own text or shape. */
export function BallChip({ label, size, fresh = false }: { label: string; size?: 'small' | 'tiny'; fresh?: boolean }) {
  const isExtra = label.endsWith('wd') || label.startsWith('nb');
  const look = isExtra ? 'chip-extra' : (LOOK[label] ?? '');
  const [, before = '', word = '', after = ''] = /^(\d*)([a-z]*)(\d*)$/.exec(label) ?? [];
  return (
    <span role="img" aria-label={describeBall(label)} className={`chip ${look} ${size ? `chip-${size}` : ''} ${fresh ? 'pop-in chip-fresh' : ''}`}>
      {label === '0' ? (
        <Seam />
      ) : (
        <span aria-hidden>
          {word ? (
            <>
              {before || after || '1'}
              <sup>{word}</sup>
            </>
          ) : (
            label
          )}
        </span>
      )}
    </span>
  );
}

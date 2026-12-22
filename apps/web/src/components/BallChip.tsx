/** "0", "3", "4", "6", "W", "1wd", "nb4", "2lb", "1b": the labels the server uses for a delivery. */
export function describeBall(label: string): string {
  if (label === 'W') return 'wicket';
  if (label === '0') return 'dot';
  if (label === '4') return 'four';
  if (label === '6') return 'six';
  if (label.endsWith('wd')) return label === '1wd' ? 'wide' : `${parseInt(label)} wides`;
  if (label.startsWith('nb')) return label === 'nb' ? 'no-ball' : `no-ball and ${label.slice(2)}`;
  if (label.endsWith('lb')) return label === '1lb' ? 'leg bye' : `${parseInt(label)} leg byes`;
  if (label.endsWith('b')) return label === '1b' ? 'bye' : `${parseInt(label)} byes`;
  return label;
}

const LOOK: Record<string, string> = { '0': 'chip-dot', '4': 'chip-four', '6': 'chip-six', W: 'chip-wicket' };

/** One delivery. Colour is never the only sign: every chip also has its own text or shape. */
export function BallChip({ label, small = false, fresh = false }: { label: string; small?: boolean; fresh?: boolean }) {
  const isExtra = label.endsWith('wd') || label.startsWith('nb');
  const look = isExtra ? 'chip-extra' : (LOOK[label] ?? '');
  const [, before = '', word = '', after = ''] = /^(\d*)([a-z]*)(\d*)$/.exec(label) ?? [];
  return (
    <span role="img" aria-label={describeBall(label)} className={`chip ${look} ${small ? 'chip-small' : ''} ${fresh ? 'pop-in chip-fresh' : ''}`}>
      {label !== '0' && (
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

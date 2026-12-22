/** Shows a score; only the characters that changed roll in. A new `key` makes React replace just those. */
export function RollingNumber({ value }: { value: string }) {
  return (
    <span aria-hidden>
      {[...value].map((char, i) => (
        <span key={`${i}-${char}`} className="roll">
          {char}
        </span>
      ))}
    </span>
  );
}

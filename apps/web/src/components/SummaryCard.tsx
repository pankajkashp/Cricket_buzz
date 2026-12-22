import type { InningsSummary } from '../lib/types';

/** The story of a finished innings: a short text and exactly 3 highlights, each with the balls that prove it. */
export function SummaryCard({ item }: { item: InningsSummary }) {
  const title = `${item.team.name} ${item.score}`;
  return (
    <section aria-label={`Summary: ${title}`} className="overflow-hidden rounded-card bg-surface">
      <h3 className="on-team heading px-4 py-2.5" style={{ background: item.team.colour }}>
        {title}
      </h3>
      <div className="grid gap-3 p-4">
        <p>{item.summary}</p>
        <ol className="divide-y divide-line border-t border-line">
          {item.highlights.map((h) => (
            <li key={h.text}>
              <details>
                <summary className="min-h-12 cursor-pointer content-center py-2 font-semibold">{h.text}</summary>
                <ul className="pb-2 text-sm">
                  {h.evidence.map((e) => (
                    <li key={e.seq} className="flex gap-3 py-1.5">
                      <span className="w-10 flex-none font-display font-bold tabular-nums text-muted">{e.over}</span>
                      {e.text}
                    </li>
                  ))}
                  {h.evidence.length === 0 && <li className="text-muted">No boundary came in it, only runs between the wickets.</li>}
                </ul>
              </details>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

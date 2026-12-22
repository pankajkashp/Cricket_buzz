import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useOvers } from '../lib/queries';
import type { Game, OverTotal } from '../lib/types';
import { ErrorState } from './states';

const axis = { stroke: 'var(--line)', tick: { fill: 'var(--muted)', fontSize: 13 }, tickLine: false } as const;
const tooltip = {
  contentStyle: { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10, color: 'var(--text)' },
  itemStyle: { color: 'var(--text)' },
  isAnimationActive: false,
} as const;

/** Total runs after each over, for both innings, over by over: the "worm". */
export function wormOf(overs: OverTotal[]) {
  const total = { 1: 0, 2: 0 };
  const rows: { over: number; first?: number; second?: number }[] = [{ over: 0, first: 0 }];
  for (const o of overs) {
    total[o.innings as 1 | 2] += o.runs;
    const row = (rows[o.over + 1] ??= { over: o.over + 1 });
    if (o.innings === 1) row.first = total[1];
    else {
      rows[0]!.second = 0;
      row.second = total[2];
    }
  }
  return rows;
}

export default function Charts({ matchId, game }: { matchId: string; game: Game }) {
  const { data, error, refetch } = useOvers(matchId);
  const [chosen, setChosen] = useState<number | null>(null);
  if (error && !data) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  if (!data) return <div role="status" aria-label="Loading the charts" className="skeleton h-72" />;

  const innings = chosen ?? game.currentInnings;
  const nameOf = (n: number) => game.teams.find((t) => t.id === game.innings[n - 1]?.battingTeamId)?.shortName ?? '';
  const bars = data.filter((o) => o.innings === innings).map((o) => ({ ...o, label: o.over + 1, boundaryRuns: o.boundary ? o.runs : '' }));
  const chasing = data.some((o) => o.innings === 2);

  return (
    <div className="grid gap-8">
      <section aria-labelledby="per-over-title">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 id="per-over-title" className="font-semibold">
            Runs per over, {nameOf(innings)}
          </h3>
          {chasing && (
            <button
              type="button"
              className="min-h-11 text-sm font-semibold underline underline-offset-4"
              onClick={() => setChosen(innings === 1 ? 2 : 1)}
            >
              Show {nameOf(innings === 1 ? 2 : 1)}
            </button>
          )}
        </div>
        <p className="mb-2 flex items-center gap-2 text-sm text-muted">
          <span aria-hidden className="size-3 rounded-[3px] bg-four" /> overs with a four or a six, with their runs
        </p>
        <div aria-hidden className="h-52">
          <ResponsiveContainer>
            <BarChart data={bars} margin={{ top: 18, right: 0, bottom: 0, left: -24 }} accessibilityLayer={false}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="label" {...axis} />
              <YAxis allowDecimals={false} {...axis} axisLine={false} />
              <Tooltip {...tooltip} cursor={{ fill: 'var(--raise)' }} labelFormatter={(n) => `Over ${n}`} formatter={(runs) => [runs, 'Runs']} />
              <Bar dataKey="runs" maxBarSize={20} radius={[4, 4, 0, 0]} isAnimationActive={false}>
                {bars.map((b) => (
                  <Cell key={b.over} fill={b.boundary ? 'var(--four)' : 'var(--bar)'} />
                ))}
                <LabelList dataKey="boundaryRuns" position="top" fill="var(--text)" fontSize={12} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section aria-labelledby="worm-title">
        <h3 id="worm-title" className="mb-3 font-semibold">
          Total after each over
        </h3>
        <p className="mb-2 flex flex-wrap gap-x-5 text-sm text-muted">
          {chasing && (
            <span className="flex items-center gap-2">
              <span aria-hidden className="w-6 border-t-2 border-text" /> {nameOf(2)}, chasing
            </span>
          )}
          <span className="flex items-center gap-2">
            <span aria-hidden className="w-6 border-t-2 border-dashed border-muted" /> {nameOf(1)}, batted first
          </span>
        </p>
        <div aria-hidden className="h-60">
          <ResponsiveContainer>
            <LineChart data={wormOf(data)} margin={{ top: 8, right: 8, bottom: 0, left: -16 }} accessibilityLayer={false}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="over" type="number" domain={[0, 20]} ticks={[0, 5, 10, 15, 20]} {...axis} />
              <YAxis allowDecimals={false} {...axis} axisLine={false} />
              <Tooltip {...tooltip} cursor={{ stroke: 'var(--muted)' }} labelFormatter={(n) => `After over ${n}`} />
              <Line
                dataKey="first"
                name={nameOf(1)}
                stroke="var(--muted)"
                strokeWidth={2}
                strokeDasharray="6 4"
                dot={false}
                isAnimationActive={false}
              />
              <Line dataKey="second" name={nameOf(2)} stroke="var(--text)" strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      <details>
        <summary className="min-h-11 cursor-pointer content-center font-semibold">Show the numbers as a table</summary>
        <table className="score-table">
          <caption className="sr-only">Runs and wickets per over</caption>
          <thead>
            <tr>
              <th scope="col">Over</th>
              <th scope="col">{nameOf(1)}</th>
              {chasing && <th scope="col">{nameOf(2)}</th>}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 1 + Math.max(...data.map((o) => o.over)) }, (_, over) => (
              <tr key={over}>
                <th scope="row">{over + 1}</th>
                {(chasing ? [1, 2] : [1]).map((n) => {
                  const o = data.find((x) => x.innings === n && x.over === over);
                  return <td key={n}>{o ? `${o.runs}${o.wickets ? ` (${o.wickets} wkt)` : ''}` : '–'}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

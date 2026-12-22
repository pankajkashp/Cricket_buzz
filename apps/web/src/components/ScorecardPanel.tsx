import { lazy, Suspense } from 'react';
import type { Game, Innings } from '../lib/types';
import { useMatch } from '../store/match';
import { useSummaries } from '../lib/queries';
import { EmptyState } from './states';
import { SummaryCard } from './SummaryCard';

const Charts = lazy(() => import('./Charts')); // the chart library is big: load it only here

function Head({ first, columns }: { first: string; columns: [short: string, long: string][] }) {
  return (
    <thead>
      <tr>
        <th scope="col">{first}</th>
        {columns.map(([short, long]) => (
          <th key={short} scope="col">
            <abbr title={long}>{short}</abbr>
          </th>
        ))}
      </tr>
    </thead>
  );
}

function InningsCard({ inn, game }: { inn: Innings; game: Game }) {
  const team = game.teams.find((t) => t.id === inn.battingTeamId)!;
  const { wides, noBalls, byes, legByes } = inn.extras;
  return (
    <section aria-label={`${team.name}, innings ${inn.number}`} className="grid gap-4">
      <h3 className="flex items-center gap-3 border-l-[3px] pl-3" style={{ borderColor: team.colour }}>
        <span className="font-semibold">{team.name}</span>
        <span className="figure ml-auto">
          {inn.runs}-{inn.wickets}
        </span>
        <span className="font-display font-bold text-muted">{inn.overs}</span>
      </h3>
      {inn.target !== null && (
        <p className="text-sm text-muted">
          Target {inn.target}
          {!inn.complete && `, ${inn.required} more to win`}
        </p>
      )}
      <table className="score-table">
        <caption className="sr-only">Batting, {team.name}</caption>
        <Head
          first="Batter"
          columns={[
            ['R', 'Runs'],
            ['B', 'Balls faced'],
            ['4s', 'Fours'],
            ['6s', 'Sixes'],
            ['SR', 'Strike rate'],
          ]}
        />
        <tbody>
          {inn.batting.map((b) => (
            <tr key={b.id}>
              <th scope="row">
                {b.name}
                <span className="block text-[13px] font-normal text-muted">{b.out ? b.dismissal : 'not out'}</span>
              </th>
              <td className="text-base font-extrabold">{b.runs}</td>
              <td>{b.balls}</td>
              <td>{b.fours}</td>
              <td>{b.sixes}</td>
              <td>{b.strikeRate.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-sm">
        <span className="label">Extras </span>
        {wides + noBalls + byes + legByes}{' '}
        <span className="text-muted">
          (wides {wides}, no-balls {noBalls}, byes {byes}, leg byes {legByes})
        </span>
      </p>
      <table className="score-table">
        <caption className="sr-only">Bowling to {team.name}</caption>
        <Head
          first="Bowler"
          columns={[
            ['O', 'Overs'],
            ['M', 'Maidens'],
            ['R', 'Runs given'],
            ['W', 'Wickets'],
            ['Econ', 'Runs per over'],
          ]}
        />
        <tbody>
          {inn.bowling.map((b) => (
            <tr key={b.id}>
              <th scope="row">{b.name}</th>
              <td>{b.overs}</td>
              <td>{b.maidens}</td>
              <td>{b.runs}</td>
              <td className="text-base font-extrabold">{b.wickets}</td>
              <td>{b.economy.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-sm">
        <span className="label">Fall of wickets </span>
        {inn.fallOfWickets.length === 0 ? 'none yet' : inn.fallOfWickets.map((f) => `${f.runs}-${f.wicket} (${f.name}, ${f.overs})`).join(', ')}
      </p>
      {!inn.complete && (
        <p className="text-sm">
          <span className="label">Partnership </span>
          {inn.partnership.runs} off {inn.partnership.balls}
        </p>
      )}
    </section>
  );
}

export function ScorecardPanel({ matchId }: { matchId: string }) {
  const game = useMatch((s) => s.state?.game);
  const summaries = useSummaries(matchId).data?.filter((s) => s.gameId === game?.id) ?? [];
  const started = game?.innings.filter((i) => i.bowling.length > 0) ?? [];
  return (
    <section aria-labelledby="scorecard-title">
      <h2 id="scorecard-title" className="heading heading-block mb-3 lg:sr-only">
        Scorecard
      </h2>
      {!game ? (
        <div role="status" aria-label="Loading the scorecard" className="skeleton h-96" />
      ) : started.length === 0 ? (
        <EmptyState title="The scorecard starts with the first ball" />
      ) : (
        <div className="grid gap-10 pt-2">
          {started.toReversed().map((inn) => (
            <div key={inn.number} className="grid gap-4">
              <InningsCard inn={inn} game={game} />
              {summaries
                .filter((s) => s.innings === inn.number)
                .map((s) => (
                  <SummaryCard key={s.innings} item={s} />
                ))}
            </div>
          ))}
          <Suspense fallback={<div role="status" aria-label="Loading the charts" className="skeleton h-72" />}>
            <Charts matchId={matchId} game={game} />
          </Suspense>
        </div>
      )}
    </section>
  );
}

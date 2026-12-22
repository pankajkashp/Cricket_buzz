import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { OverStrip } from '../components/OverStrip';
import { ErrorState } from '../components/states';
import { api, DEMO_MATCH, type ApiError } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { Team, ThisOver } from '../lib/types';

type MatchCard = {
  id: string;
  title: string;
  status: 'LIVE' | 'PAUSED';
  teams: Team[];
  score: { battingTeamId: string; runs: number; wickets: number; overs: string; target: number | null } | null;
  thisOver: ThisOver | null;
};

const HOW = [
  ['Call the over', 'Pick the runs before its first ball. Exact is worth 10 points, one step off is worth 3.', 'predict'],
  ['Talk it through', 'Chat with everyone who is watching. Abuse is stopped before anyone reads it.', 'chat'],
  ['Ask the match', 'Who is the top scorer? What came off the last 5 overs? Answers come from the balls bowled, nothing else.', 'ask'],
];

function LiveMatch({ match }: { match: MatchCard }) {
  const { score, teams } = match;
  return (
    <Link to={`/match/${match.id}`} className="block overflow-hidden rounded-card bg-surface">
      {teams.map((team) => {
        const batting = team.id === score?.battingTeamId;
        return (
          <span key={team.id} className="flex items-center gap-3 border-b border-line pr-4">
            <span
              className="slant-end w-24 py-3 pl-3.5 font-display text-[26px] font-extrabold italic leading-none text-white"
              style={{ background: team.colour }}
            >
              {team.shortName}
            </span>
            <span className={batting ? 'font-semibold' : 'text-muted'}>{team.name}</span>
            {batting && (
              <span className="ml-auto text-right font-display text-[26px] font-extrabold italic leading-none tabular-nums">
                {score.runs}-{score.wickets} <span className="text-base font-bold not-italic text-muted">{score.overs}</span>
              </span>
            )}
          </span>
        );
      })}
      <OverStrip over={match.thisOver} bowler={undefined} />
      <span className="button w-full rounded-none">Watch live</span>
    </Link>
  );
}

export function HomePage() {
  const session = useAuth((s) => s.session);
  const { data, error, refetch } = useQuery<{ matches: MatchCard[] }, ApiError>({
    queryKey: ['matches'],
    queryFn: () => api('/matches'),
    refetchInterval: 5000,
  });
  return (
    <main id="main" className="mx-auto grid max-w-[1280px] items-center gap-8 px-4 pb-24 pt-6 lg:grid-cols-2 lg:gap-12 lg:px-6 lg:pt-12">
      <div className="grid gap-4">
        <h1 className="font-display text-[60px] font-extrabold italic uppercase leading-[0.9] lg:text-[76px]">
          <span className="block">Every ball.</span> The moment it happens.
        </h1>
        <p className="max-w-[52ch] text-muted">
          Lose your signal in the 19th over and come back to every ball you missed. Call the runs in the next over before it starts, and see who reads
          the game best.
        </p>
        {!session && (
          <p>
            <Link to="/signup" className="font-semibold underline underline-offset-4">
              Create an account
            </Link>{' '}
            to predict and chat. Watching needs none.
          </p>
        )}
      </div>
      <div>
        {error && !data ? (
          <ErrorState message={error.message} onRetry={() => void refetch()} />
        ) : data ? (
          data.matches.map((m) => <LiveMatch key={m.id} match={m} />)
        ) : (
          <div role="status" aria-label="Loading the match" className="skeleton h-44" />
        )}
      </div>
      <ul className="grid gap-6 border-t border-line pt-6 lg:col-span-2 lg:grid-cols-3 lg:gap-12">
        {HOW.map(([title, text, tab]) => (
          <li key={tab}>
            <h2 className="heading">
              <Link to={`/match/${DEMO_MATCH}/${tab}`} className="underline-offset-4 hover:underline">
                {title}
              </Link>
            </h2>
            <p className="mt-1 max-w-[44ch] text-muted">{text}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}

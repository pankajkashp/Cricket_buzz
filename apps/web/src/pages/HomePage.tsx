import { Play } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ConnectionBar } from '../components/ConnectionBar';
import { InstallButton } from '../components/InstallButton';
import { LiveAnnouncer } from '../components/LiveAnnouncer';
import { LiveTag } from '../components/LiveTag';
import { OverStrip } from '../components/OverStrip';
import { Pitch } from '../components/Pitch';
import { OpenOver } from '../components/PredictPanel';
import { RollingNumber } from '../components/RollingNumber';
import { nextBall, shownInnings } from '../components/Scoreboard';
import { ErrorState } from '../components/states';
import { SwingChart } from '../components/SwingChart';
import { WinBar } from '../components/WinBar';
import { DEMO_MATCH } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useChat } from '../lib/queries';
import type { MatchState } from '../lib/types';
import { useMatch } from '../store/match';
import { useMatchFeed } from '../store/useMatchFeed';

const NO_TEAM = '#24201c'; // the board before the first score is loaded

/** The live score as a stadium board, in the colour of the team that is batting. */
function Board({ state }: { state: MatchState }) {
  const connection = useMatch((s) => s.connection);
  const { game, inn, team } = shownInnings(state);
  const other = game.teams.find((t) => t.id !== team.id)!;
  const line =
    game.result ?? (inn.target === null ? `Batting first at ${inn.runRate.toFixed(2)} an over` : `Need ${inn.required} off ${120 - inn.legalBalls}`);
  return (
    <div>
      <p className="mb-2 flex flex-wrap items-center gap-3 text-lg font-semibold">
        <LiveTag connection={connection} status={state.status} />
        {team.name} v {other.name}
      </p>
      <p className="flex items-baseline gap-4 font-display font-extrabold italic leading-[0.85] tabular-nums">
        <span className="sr-only">
          {inn.runs} for {inn.wickets} after {inn.overs} overs
        </span>
        <span className="text-[clamp(112px,17vw,232px)] tracking-tight">
          <RollingNumber value={`${inn.runs}-${inn.wickets}`} />
        </span>
        <span aria-hidden className="text-[clamp(28px,4vw,52px)]">
          {inn.overs}
        </span>
      </p>
      <p className="mt-4 font-display text-[clamp(24px,3vw,38px)] font-extrabold italic leading-none">{line}</p>
      {!game.result && (
        <div className="mt-5 max-w-[640px]">
          <WinBar game={game} onTeam />
        </div>
      )}
    </div>
  );
}

function Preview({ title, to, link, children }: { title: string; to: string; link: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="heading heading-block">{title}</h2>
      {children}
      <Link to={to} className="mt-auto flex min-h-11 items-center self-start font-semibold underline underline-offset-4">
        {link}
      </Link>
    </section>
  );
}

function LatestMessages() {
  const { data } = useChat(DEMO_MATCH);
  if (!data) return <div className="skeleton h-28" />;
  if (data.length === 0) return <p className="text-muted">Nobody has said anything yet. The first word is yours.</p>;
  return (
    <ul className="grid gap-2">
      {data.slice(-3).map((m) => (
        <li key={m.id} className="line-clamp-2 wrap-anywhere">
          <span className="font-bold">{m.user.name}</span> {m.text}
        </li>
      ))}
    </ul>
  );
}

export function HomePage() {
  const session = useAuth((s) => s.session);
  const { error, retry } = useMatchFeed(DEMO_MATCH);
  const state = useMatch((s) => s.state);
  const last = useMatch((s) => s.balls.at(-1));
  const connection = useMatch((s) => s.connection);
  const shown = state?.game && shownInnings(state);
  const page = `/match/${DEMO_MATCH}`;

  return (
    <main id="main" className="pb-24">
      <div className="on-team relative transition-colors duration-500" style={{ background: shown?.team.colour ?? NO_TEAM }}>
        <div className="mx-auto grid max-w-[1280px] lg:grid-cols-[minmax(0,1fr)_minmax(0,480px)]">
          <div className="px-4 py-8 lg:px-6 lg:py-14">
            <div className="min-h-[190px] lg:min-h-[290px]">{state?.game && <Board state={state} />}</div>
            {/* The one thing to do on this page. Its ::after covers the whole board, so a tap on the score works too. */}
            <Link
              to={page}
              className="button mt-6 min-h-14 w-full text-lg font-bold after:absolute after:inset-0 after:content-[''] sm:w-fit sm:px-10"
            >
              <Play size={22} fill="currentColor" aria-hidden />
              Watch the match
            </Link>
          </div>
          <div className="hero-side grid content-center justify-items-start gap-4 bg-black/30 px-4 py-8 lg:py-14 lg:pl-20 lg:pr-6">
            <h1 className="font-display text-[40px] font-extrabold italic uppercase leading-[0.95] lg:text-[52px]">
              <span className="block">Every ball.</span> The moment it happens.
            </h1>
            <p className="max-w-[44ch]">Lose your signal in the 19th over and come back to every ball you missed.</p>
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-[1280px] gap-10 px-4 lg:px-6">
        <div>
          {error ? (
            <div className="pt-6">
              <ErrorState message={error.message} onRetry={retry} />
            </div>
          ) : (
            <div className="-mx-4 bg-surface lg:mx-0">
              <Pitch ball={last} next={state?.game ? nextBall(state, connection) : null} />
              <OverStrip over={state?.game?.thisOver ?? null} bowler={shown?.inn.bowling.find((b) => b.current)?.name} />
            </div>
          )}
          <ConnectionBar />
        </div>

        <SwingChart matchId={DEMO_MATCH} wide />

        <div className="grid gap-10 lg:grid-cols-3 lg:gap-12">
          <Preview title="Call it" to={`${page}/predict`} link="See the leaderboard">
            <OpenOver matchId={DEMO_MATCH} />
          </Preview>
          <Preview title="Fan chat" to={`${page}/chat`} link={session ? 'Join the chat' : 'Read the chat, sign in to join'}>
            <LatestMessages />
          </Preview>
          <Preview title="Ask the match" to={`${page}/ask`} link="Ask a question">
            <p>Who will win? Who is the top scorer? What came off the last 5 overs?</p>
            <p className="text-muted">Answers come from the balls that were bowled, nothing else.</p>
          </Preview>
        </div>
        <div className="justify-self-start empty:hidden">
          <InstallButton />
        </div>
      </div>
      <LiveAnnouncer />
    </main>
  );
}

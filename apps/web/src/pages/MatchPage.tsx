import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { AskPanel } from '../components/AskPanel';
import { ChatPanel } from '../components/ChatPanel';
import { ConnectionBar } from '../components/ConnectionBar';
import { Feed } from '../components/Feed';
import { LiveAnnouncer } from '../components/LiveAnnouncer';
import { MatchTabs, TABS, type TabName } from '../components/MatchTabs';
import { PredictPanel } from '../components/PredictPanel';
import { CompactScore, Scoreboard, ScoreboardSkeleton } from '../components/Scoreboard';
import { ScorecardPanel } from '../components/ScorecardPanel';
import { EmptyState, ErrorState } from '../components/states';
import { useDesktop } from '../lib/useDesktop';
import { useMatch } from '../store/match';
import { useMatchFeed } from '../store/useMatchFeed';

function Panel({ tab, matchId }: { tab: TabName; matchId: string }) {
  if (tab === 'live') return <Feed matchId={matchId} />;
  if (tab === 'scorecard') return <ScorecardPanel matchId={matchId} />;
  return (
    <OnlineOnly>
      {tab === 'predict' && <PredictPanel matchId={matchId} />}
      {tab === 'chat' && <ChatPanel matchId={matchId} />}
      {tab === 'ask' && <AskPanel matchId={matchId} />}
    </OnlineOnly>
  );
}

/** Offline, every button and field in predict, chat and ask is disabled at once. The connection bar says why. */
function OnlineOnly({ children }: { children: ReactNode }) {
  const offline = useMatch((s) => s.connection === 'offline');
  return (
    <fieldset disabled={offline} className="contents">
      {children}
    </fieldset>
  );
}

/** On iPhones the keyboard covers the page without resizing it. The chat uses this height to stay above it. */
function useVisibleHeight() {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const update = () => document.documentElement.style.setProperty('--visible-height', `${view.height}px`);
    update();
    view.addEventListener('resize', update);
    return () => view.removeEventListener('resize', update);
  }, []);
}

export function MatchPage() {
  const { id = '', tab: inUrl = 'live' } = useParams();
  const { error, retry } = useMatchFeed(id);
  const state = useMatch((s) => s.state);
  const desktop = useDesktop();
  const navigate = useNavigate();
  useVisibleHeight();

  const tab = inUrl in TABS ? (inUrl as TabName) : 'live';
  const open = (next: TabName) => {
    void navigate(`/match/${id}${next === 'live' ? '' : `/${next}`}`, { replace: true });
    window.scrollTo(0, 0);
  };
  // On a wide screen two columns have tabs. The address decides where each one starts.
  const [centre, setCentre] = useState<TabName>(tab === 'scorecard' ? 'scorecard' : 'live');
  const [side, setSide] = useState<TabName>(tab === 'ask' ? 'ask' : 'chat');

  if (error?.status === 404) {
    return (
      <main id="main" className="px-4">
        <EmptyState title="This match does not exist">Check the link, or open the live match from the home page.</EmptyState>
      </main>
    );
  }

  const score = state?.game ? <Scoreboard state={state} /> : !error && <ScoreboardSkeleton />;
  const status = (
    <>
      <ConnectionBar />
      {/* Without internet the bar above says it all, and the last known score is on the screen. */}
      {error && (navigator.onLine || !state) && <ErrorState message={error.message} onRetry={retry} />}
    </>
  );
  const panel = (name: TabName) => <Panel tab={name} matchId={id} />;

  if (desktop) {
    return (
      <main
        id="main"
        className="mx-auto grid max-w-[1280px] grid-cols-[300px_minmax(0,1fr)_280px] items-start gap-6 px-6 pb-12 xl:grid-cols-[340px_minmax(0,1fr)_320px]"
      >
        {/* tabIndex: the column scrolls, and after a game it has no button that would let the keyboard in. */}
        <div className="column-scroll grid gap-4" tabIndex={0} role="region" aria-label="Score and prediction">
          {score}
          {status}
          {panel('predict')}
        </div>
        <MatchTabs label="Match" names={['live', 'scorecard']} value={centre} onChange={setCentre} bar="top" panel={panel} />
        <div className="sticky top-4">
          <MatchTabs label="Talk" names={['chat', 'ask']} value={side} onChange={setSide} bar="top" panel={panel} />
        </div>
        <LiveAnnouncer />
      </main>
    );
  }
  return (
    <main id="main" className="mx-auto grid max-w-[640px] grid-cols-[minmax(0,1fr)] gap-3 px-3 pb-24">
      {tab === 'live' ? score : state?.game && <CompactScore state={state} />}
      {status}
      <MatchTabs label="Match" names={Object.keys(TABS) as TabName[]} value={tab} onChange={open} bar="bottom" panel={panel} />
      <LiveAnnouncer />
    </main>
  );
}

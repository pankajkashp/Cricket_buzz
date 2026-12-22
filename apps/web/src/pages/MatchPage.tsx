import { useParams } from 'react-router';
import { ConnectionBar } from '../components/ConnectionBar';
import { Feed } from '../components/Feed';
import { LiveAnnouncer } from '../components/LiveAnnouncer';
import { Scoreboard, ScoreboardSkeleton } from '../components/Scoreboard';
import { EmptyState, ErrorState } from '../components/states';
import { useMatch } from '../store/match';
import { useMatchFeed } from '../store/useMatchFeed';

export function MatchPage() {
  const { id = '' } = useParams();
  const { error, retry } = useMatchFeed(id);
  const state = useMatch((s) => s.state);
  const connection = useMatch((s) => s.connection);

  if (error?.status === 404) {
    return (
      <main id="main" className="px-4">
        <EmptyState title="This match does not exist">Check the link, or open the live match from the home page.</EmptyState>
      </main>
    );
  }
  return (
    <main id="main" className="mx-auto grid max-w-[1280px] items-start gap-4 px-3 pb-24 lg:grid-cols-12 lg:gap-6 lg:px-6">
      <div className="grid gap-3 lg:sticky lg:top-4 lg:col-span-5">
        {state?.game ? <Scoreboard state={state} /> : !error && <ScoreboardSkeleton />}
        <ConnectionBar />
        {error && <ErrorState message={error.message} onRetry={retry} />}
      </div>
      <section aria-labelledby="feed-title" className="lg:col-span-7">
        <h2 id="feed-title" className="heading py-2">
          Ball by ball
        </h2>
        {(connection !== 'connecting' || state) && !error && <Feed />}
      </section>
      <LiveAnnouncer />
    </main>
  );
}

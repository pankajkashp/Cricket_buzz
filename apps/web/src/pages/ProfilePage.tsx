import { Navigate } from 'react-router';
import { InstallButton } from '../components/InstallButton';
import { PickList } from '../components/PredictPanel';
import { EmptyState, ErrorState } from '../components/states';
import { DEMO_MATCH } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useLeaderboard, usePredictions } from '../lib/queries';

export function ProfilePage() {
  const { session, signOut } = useAuth();
  const picks = usePredictions(DEMO_MATCH);
  const me = useLeaderboard(DEMO_MATCH).data?.me;
  if (!session) return <Navigate to="/login" state={{ from: '/profile' }} replace />;
  const { name, email, role } = session.user;
  return (
    <main id="main" className="mx-auto grid w-full max-w-[640px] gap-8 px-4 pb-24 pt-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="heading truncate text-[38px]">{name}</h1>
          <p className="text-muted wrap-anywhere">
            {email}
            {role === 'ADMIN' && ', admin'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <InstallButton />
          <button type="button" onClick={signOut} className="button button-quiet">
            Sign out
          </button>
        </div>
      </div>
      {me && (
        <dl className="grid grid-cols-3 border-y border-line">
          {[
            ['Points', me.points],
            ['Rank', me.rank],
            ['Exact', `${me.accuracy}%`],
          ].map(([label, value]) => (
            <div key={label} className="border-r border-line px-3 py-3 last:border-r-0">
              <dt className="label">{label}</dt>
              <dd className="figure">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <section aria-labelledby="history-title">
        <h2 id="history-title" className="heading heading-block">
          All your picks
        </h2>
        {picks.error ? (
          <ErrorState message={picks.error.message} onRetry={() => void picks.refetch()} />
        ) : !picks.data ? (
          <div role="status" aria-label="Loading your picks" className="skeleton h-40" />
        ) : picks.data.length === 0 ? (
          <EmptyState title="You have not called an over yet">Open the match and predict the next one.</EmptyState>
        ) : (
          <PickList picks={picks.data} showGame />
        )}
      </section>
    </main>
  );
}

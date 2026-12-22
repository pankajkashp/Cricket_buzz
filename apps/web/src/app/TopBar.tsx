import { Link, useLocation } from 'react-router';
import { ThemeSwitch } from '../components/ThemeSwitch';
import { Wordmark } from '../components/Wordmark';
import { useAuth } from '../lib/auth';

export function TopBar() {
  const { session, signOut } = useAuth();
  const { pathname } = useLocation();
  return (
    <header className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-4 px-4 lg:px-6">
      <Link to="/" aria-label="Krikbuzz Live, home">
        <Wordmark />
      </Link>
      <div className="flex items-center gap-2">
        <ThemeSwitch />
        {session ? (
          <button type="button" onClick={signOut} className="min-h-11 px-2 text-sm font-semibold" title={`Signed in as ${session.user.name}`}>
            Sign out
          </button>
        ) : (
          <Link to="/login" state={{ from: pathname }} className="grid min-h-11 place-items-center px-2 text-sm font-semibold">
            Sign in
          </Link>
        )}
      </div>
    </header>
  );
}

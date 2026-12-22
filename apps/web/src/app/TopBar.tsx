import { Link, useLocation } from 'react-router';
import { ThemeSwitch } from '../components/ThemeSwitch';
import { Wordmark } from '../components/Wordmark';
import { useAuth } from '../lib/auth';

const item = 'flex min-h-11 items-center px-2 text-sm font-semibold';

export function TopBar() {
  const session = useAuth((s) => s.session);
  const { pathname } = useLocation();
  return (
    <header className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-4 px-4 lg:px-6">
      <Link to="/">
        <Wordmark />
      </Link>
      <div className="flex items-center gap-2">
        <ThemeSwitch />
        {session ? (
          <>
            {session.user.role === 'ADMIN' && (
              <Link to="/admin" className={item}>
                Admin
              </Link>
            )}
            <Link to="/profile" className={`${item} max-w-32`}>
              <span className="truncate">{session.user.name}</span>
            </Link>
          </>
        ) : (
          <Link to="/login" state={{ from: pathname }} className={item}>
            Sign in
          </Link>
        )}
      </div>
    </header>
  );
}

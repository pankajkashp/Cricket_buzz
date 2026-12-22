import { Link, useLocation } from 'react-router';

export function SignInPrompt({ children }: { children: string }) {
  const { pathname } = useLocation();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-muted">{children}</p>
      <Link to="/login" state={{ from: pathname }} className="button">
        Sign in
      </Link>
    </div>
  );
}

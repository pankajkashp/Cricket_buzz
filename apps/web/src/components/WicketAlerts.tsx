import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import { useAuth } from '../lib/auth';
import { alertState, turnOffAlerts, turnOnAlerts, type AlertState } from '../lib/push';

const KEY = ['alerts'];
const isIphone = /iPhone|iPad/.test(navigator.userAgent);

/** The switch for wicket notifications. The browser is asked for permission only when the fan taps it. */
export function WicketAlerts() {
  const session = useAuth((s) => s.session);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const queries = useQueryClient();
  const state = useQuery({ queryKey: KEY, queryFn: alertState }).data;
  const change = useMutation<AlertState, Error>({
    mutationFn: () => (state === 'on' ? turnOffAlerts() : turnOnAlerts()),
    onSuccess: (next) => queries.setQueryData(KEY, next),
  });

  if (!state) return <div className="min-h-12" />;
  if (state === 'unsupported') {
    return isIphone ? (
      <p className="text-sm text-muted">For wicket alerts on an iPhone: Share, Add to Home Screen, then open the app from there.</p>
    ) : null;
  }
  if (state === 'blocked') {
    return <p className="text-sm text-muted">Wicket alerts are blocked. Allow notifications for this site in your browser settings.</p>;
  }
  const on = state === 'on';
  const Icon = on ? BellRing : Bell;
  function onClick() {
    if (session) change.mutate();
    else void navigate('/login', { state: { from: pathname, reason: 'Sign in to get an alert for every wicket.' } });
  }
  return (
    <div>
      <button type="button" aria-pressed={on} disabled={change.isPending} onClick={onClick} className="button button-quiet w-full px-4">
        <Icon size={18} aria-hidden className={on ? 'text-live' : ''} />
        {on ? 'Wicket alerts are on' : 'Alert me at every wicket'}
      </button>
      {change.error && (
        <p role="alert" className="mt-2 border-l-2 border-wkt pl-3 text-sm">
          The alerts could not be changed. {change.error.name === 'AbortError' ? 'This browser has no push service.' : change.error.message}
        </p>
      )}
    </div>
  );
}

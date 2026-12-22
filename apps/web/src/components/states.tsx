import type { ReactNode } from 'react';

const line = { fill: 'none', stroke: 'var(--muted)', strokeWidth: 1.5, strokeLinecap: 'round' as const };

export function StumpsArt() {
  return (
    <svg viewBox="0 0 96 72" width="96" height="72" aria-hidden>
      <path {...line} d="M36 16v48M48 16v48M60 16v48M35 12h12M49 12h12M16 64h64" />
    </svg>
  );
}

export function BallArt() {
  return (
    <svg viewBox="0 0 96 72" width="96" height="72" aria-hidden>
      <g {...line} transform="rotate(-25 48 36)">
        <circle cx="48" cy="36" r="24" />
        <path d="M44 12.5v47M52 12.5v47" strokeDasharray="4 4" />
      </g>
    </svg>
  );
}

export function EmptyState({ art = <StumpsArt />, title, children }: { art?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2 px-4 py-12 text-center">
      {art}
      <p className="font-semibold">{title}</p>
      {children && <div className="text-muted">{children}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="grid justify-items-start gap-3 border-l-2 border-wkt bg-surface p-4">
      <p>{message}</p>
      <button type="button" onClick={onRetry} className="button button-quiet">
        Try again
      </button>
    </div>
  );
}

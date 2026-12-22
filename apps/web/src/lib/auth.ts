import { create } from 'zustand';
import type { User } from './types';

const KEY = 'kb-auth';
type Session = { token: string; user: User };

function saved(): Session | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session | null;
  } catch {
    return null;
  }
}

/**
 * The login. The API contract asks for a Bearer token, so JavaScript has to hold it. In localStorage it survives a
 * reload, but a script injected into our page could read it. We answer that risk with a strict CSP (no inline or
 * foreign scripts), React's escaping, and no dangerouslySetInnerHTML anywhere.
 */
export const useAuth = create<{ session: Session | null; signIn: (s: Session) => void; signOut: () => void }>((set) => ({
  session: saved(),
  signIn(session) {
    localStorage.setItem(KEY, JSON.stringify(session));
    set({ session });
  },
  signOut() {
    localStorage.removeItem(KEY);
    set({ session: null });
  },
}));

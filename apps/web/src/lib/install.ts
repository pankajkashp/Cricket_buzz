import { create } from 'zustand';

/** Chrome's event that lets us open its install dialog. Not in the TypeScript library, because it is not a standard yet. */
type InstallEvent = Event & { prompt: () => Promise<unknown> };

/** Set while the browser offers to install the app. Safari and Firefox never do. */
export const useInstall = create<{ event: InstallEvent | null }>(() => ({ event: null }));

/** Called once at the start: the event comes early, long before the button is on the screen. */
export function startPwa(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault(); // no banner of its own: the fan finds our button
    useInstall.setState({ event: event as InstallEvent });
  });
  window.addEventListener('appinstalled', () => useInstall.setState({ event: null }));
  if (import.meta.env.PROD) void navigator.serviceWorker?.register('/sw.js').catch(() => undefined); // without it the app works as before
}

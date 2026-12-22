import { useState } from 'react';

const KEY = 'kb-theme'; // also read by public/theme.js before the first paint
export const THEMES = ['auto', 'day', 'night'] as const;
export type Theme = (typeof THEMES)[number];

const BAR_COLOUR = { day: '#F6F3EE', night: '#0F0D0B' };

/** Paints the browser's own bar in the chosen theme. With Auto each meta tag goes back to its own colour. */
function paintBrowserBar(theme: Theme) {
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = BAR_COLOUR[theme === 'auto' ? (meta.media.includes('dark') ? 'night' : 'day') : theme];
  }
}

export function useTheme() {
  const [theme, setTheme] = useState((document.documentElement.dataset.theme ?? 'auto') as Theme);
  return {
    theme,
    choose(next: Theme) {
      localStorage.setItem(KEY, next);
      document.documentElement.dataset.theme = next;
      paintBrowserBar(next);
      setTheme(next);
    },
  };
}

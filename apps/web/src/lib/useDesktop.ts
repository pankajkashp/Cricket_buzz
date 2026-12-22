import { useSyncExternalStore } from 'react';

const wide = window.matchMedia('(min-width: 1024px)'); // the same width as Tailwind's lg:

function subscribe(onChange: () => void) {
  wide.addEventListener('change', onChange);
  return () => wide.removeEventListener('change', onChange);
}

export const useDesktop = () => useSyncExternalStore(subscribe, () => wide.matches);

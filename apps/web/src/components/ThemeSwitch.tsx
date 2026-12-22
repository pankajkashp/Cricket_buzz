import { Moon, Sun, SunMoon } from 'lucide-react';
import { THEMES, useTheme } from '../lib/theme';

const ICON = { auto: SunMoon, day: Sun, night: Moon };
const NAME = { auto: 'Same as device', day: 'Day', night: 'Night' };

/** One button that steps through Auto, Day and Night: three buttons would crowd the bar on a phone. */
export function ThemeSwitch() {
  const { theme, choose } = useTheme();
  const next = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]!;
  const Icon = ICON[theme] ?? SunMoon;
  return (
    <button
      type="button"
      onClick={() => choose(next)}
      className="grid size-11 place-items-center"
      aria-label={`Theme: ${NAME[theme]}. Change to ${NAME[next]}`}
      title={`Theme: ${NAME[theme]}`}
    >
      <Icon size={20} aria-hidden />
    </button>
  );
}

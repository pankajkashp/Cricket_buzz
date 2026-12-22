import * as Tabs from '@radix-ui/react-tabs';
import { ListOrdered, MessageCircle, Radio, SearchCheck, Target } from 'lucide-react';
import type { ReactNode } from 'react';
import { ErrorBoundary } from './ErrorBoundary';

export const TABS = {
  live: { label: 'Live', Icon: Radio },
  scorecard: { label: 'Scorecard', Icon: ListOrdered },
  predict: { label: 'Predict', Icon: Target },
  chat: { label: 'Chat', Icon: MessageCircle },
  ask: { label: 'Ask', Icon: SearchCheck },
};
export type TabName = keyof typeof TABS;

type Props = {
  names: TabName[];
  value: TabName;
  onChange: (tab: TabName) => void;
  /** bottom = the phone bar in reach of the thumb; top = a row of headings above a column on a wide screen. */
  bar: 'bottom' | 'top';
  label: string;
  panel: (tab: TabName) => ReactNode;
};

/** Radix gives the roles, the arrow keys and the focus order; the look is ours. */
export function MatchTabs({ names, value, onChange, bar, label, panel }: Props) {
  const list = (
    <Tabs.List aria-label={label} className={bar === 'bottom' ? 'tab-bar' : 'tab-row'}>
      {names.map((name) => {
        const { label: text, Icon } = TABS[name];
        return (
          <Tabs.Trigger key={name} value={name} className={bar === 'bottom' ? 'tab-bar-item' : 'tab-row-item'}>
            {bar === 'bottom' && <Icon size={22} strokeWidth={1.75} aria-hidden />}
            {text}
          </Tabs.Trigger>
        );
      })}
    </Tabs.List>
  );
  return (
    <Tabs.Root value={value} onValueChange={(v) => onChange(v as TabName)}>
      {bar === 'top' && list}
      {names.map((name) => (
        <Tabs.Content key={name} value={name} className="appear">
          <ErrorBoundary>{panel(name)}</ErrorBoundary>
        </Tabs.Content>
      ))}
      {bar === 'bottom' && list}
    </Tabs.Root>
  );
}

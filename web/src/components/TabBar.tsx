import type { ComponentType } from 'react';
import { IconChannels, IconHistory, IconSources } from './icons';

export type TabId = 'sources' | 'channels' | 'history';

interface TabDefinition {
  id: TabId;
  label: string;
  Icon: ComponentType<{ size?: number }>;
}

const TABS: ReadonlyArray<TabDefinition> = [
  { id: 'sources', label: 'Источники', Icon: IconSources },
  { id: 'channels', label: 'Каналы', Icon: IconChannels },
  { id: 'history', label: 'История', Icon: IconHistory },
];

interface TabBarProps {
  active: TabId;
  onChange: (tab: TabId) => void;
}

export function TabBar({ active, onChange }: TabBarProps) {
  return (
    <nav className="tabbar" aria-label="Разделы">
      <div className="tabbar__inner">
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            className={id === active ? 'tab tab--active' : 'tab'}
            onClick={() => onChange(id)}
            aria-current={id === active ? 'page' : undefined}
          >
            <span className="tab__icon">
              <Icon size={22} />
            </span>
            <span className="tab__label">{label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}

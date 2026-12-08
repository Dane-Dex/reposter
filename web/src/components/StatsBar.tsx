import type { Stats } from '../types';

interface StatsBarProps {
  stats: Stats;
}

export function StatsBar({ stats }: StatsBarProps) {
  return (
    <div className="stats">
      <div className="stat">
        <span className="stat__value">{stats.sources}</span>
        <span className="stat__label">источники</span>
      </div>
      <div className="stat">
        <span className="stat__value">{stats.channels}</span>
        <span className="stat__label">каналы</span>
      </div>
      <div className="stat">
        <span className="stat__value">{stats.sent}</span>
        <span className="stat__label">отправлено</span>
        <span className="stat__hint">+{stats.sentLast24h} за сутки</span>
      </div>
      <div className={stats.failed > 0 ? 'stat stat--danger' : 'stat'}>
        <span className="stat__value">{stats.failed}</span>
        <span className="stat__label">ошибок</span>
      </div>
    </div>
  );
}

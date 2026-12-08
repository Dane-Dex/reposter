import { useState } from 'react';
import { api, errorMessage } from '../api';
import type { Channel, Route } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { FiltersEditor } from './FiltersEditor';
import { Toggle } from './Toggle';

interface RouteCardProps {
  route: Route;
  channel: Channel | undefined;
  onReload: () => Promise<void>;
  onError: (message: string) => void;
}

export function RouteCard({ route, channel, onReload, onError }: RouteCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState<'toggle' | 'delete' | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const channelTitle = channel === undefined ? `Канал #${route.channelId}` : channel.title;

  async function handleToggle() {
    setBusy('toggle');
    try {
      await api.patchRoute(route.id, { enabled: !route.enabled });
      await onReload();
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  async function handleDelete() {
    setBusy('delete');
    try {
      await api.deleteRoute(route.id);
      setConfirmOpen(false);
      await onReload();
    } catch (error) {
      setConfirmOpen(false);
      onError(errorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <article className="card">
      <div className="route-card__head">
        <div className="route-card__info">
          <p className="route-card__channel">{channelTitle}</p>
          <p className="route-card__state">
            {route.enabled ? 'включён' : 'выключен'}
            {channel === undefined ? ' · канал удалён' : ''}
          </p>
        </div>
        <Toggle
          checked={route.enabled}
          disabled={busy !== null}
          onChange={handleToggle}
          label={route.enabled ? 'Выключить маршрут' : 'Включить маршрут'}
        />
      </div>

      <div className="card__actions">
        <button
          type="button"
          className="btn btn--sm"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
        >
          {expanded ? 'Скрыть фильтры' : 'Фильтры и замены'}
        </button>
        <span className="spacer" />
        <button
          type="button"
          className="btn btn--sm btn--danger"
          disabled={busy !== null}
          onClick={() => setConfirmOpen(true)}
        >
          Удалить
        </button>
      </div>

      {expanded && <FiltersEditor route={route} onReload={onReload} />}

      {confirmOpen && (
        <ConfirmDialog
          title="Удалить маршрут?"
          message={`Посты этого источника больше не будут уходить в «${channelTitle}».`}
          pending={busy === 'delete'}
          onConfirm={handleDelete}
          onCancel={() => setConfirmOpen(false)}
        />
      )}
    </article>
  );
}

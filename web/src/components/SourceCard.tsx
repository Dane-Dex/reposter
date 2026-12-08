import { useState } from 'react';
import { api, errorMessage } from '../api';
import { formatAbsolute, formatInterval, formatRelative, kindLabel } from '../format';
import type { Channel, PollResult, Source } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { IconChevronRight } from './icons';
import { Toggle } from './Toggle';

const INTERVAL_OPTIONS: ReadonlyArray<number> = [5, 10, 15, 30, 60];

type BusyAction = 'toggle' | 'interval' | 'poll' | 'delete';

interface SourceCardProps {
  source: Source;
  channels: Channel[];
  onOpen: () => void;
  onReload: () => Promise<void>;
  onError: (message: string) => void;
}

export function SourceCard({ source, channels, onOpen, onReload, onError }: SourceCardProps) {
  const [busy, setBusy] = useState<BusyAction | null>(null);
  const [pollResult, setPollResult] = useState<PollResult | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const boundChannels = source.routes
    .map((route) => channels.find((channel) => channel.id === route.channelId))
    .filter((channel): channel is Channel => channel !== undefined);
  const targetLabel =
    boundChannels.length === 0 ? 'канал не привязан' : boundChannels.map((channel) => channel.title).join(', ');
  const title = source.title ?? source.url;
  const intervals = INTERVAL_OPTIONS.includes(source.intervalMinutes)
    ? [...INTERVAL_OPTIONS]
    : [...INTERVAL_OPTIONS, source.intervalMinutes].sort((left, right) => left - right);

  async function handleToggle() {
    setBusy('toggle');
    try {
      await api.patchSource(source.id, { enabled: !source.enabled });
      await onReload();
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  async function handleIntervalChange(value: string) {
    const minutes = Number(value);
    if (!Number.isFinite(minutes) || minutes === source.intervalMinutes) {
      return;
    }
    setBusy('interval');
    try {
      await api.patchSource(source.id, { intervalMinutes: minutes });
      await onReload();
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      setBusy(null);
    }
  }

  async function handlePoll() {
    setBusy('poll');
    try {
      const result = await api.pollSource(source.id);
      setPollResult(result);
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
      await api.deleteSource(source.id);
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
    <article className={source.enabled ? 'card source-card' : 'card source-card source-card--off'}>
      <button type="button" className="source-card__head" onClick={onOpen}>
        <span className="source-card__top">
          <span className={`badge badge--kind badge--${source.kind}`}>{kindLabel(source.kind)}</span>
          {!source.enabled && <span className="badge badge--muted">выключен</span>}
          <span className="source-card__chevron">
            <IconChevronRight size={16} />
          </span>
        </span>
        <span className="source-card__title">{title}</span>
        {source.title !== null && <span className="source-card__url">{source.url}</span>}
      </button>

      <div className="source-card__meta">
        <span className="source-card__meta-item">{formatInterval(source.intervalMinutes)}</span>
        <span className="source-card__meta-item" title={formatAbsolute(source.lastPolledAt)}>
          {source.lastPolledAt === null ? 'ещё не опрашивался' : formatRelative(source.lastPolledAt)}
        </span>
        <span
          className={
            boundChannels.length === 0
              ? 'source-card__meta-item source-card__meta-item--warn'
              : 'source-card__meta-item'
          }
        >
          {boundChannels.length === 0 ? targetLabel : `→ ${targetLabel}`}
        </span>
      </div>

      {source.lastError !== null && <p className="source-card__error">{source.lastError}</p>}

      {pollResult !== null && (
        <p className={pollResult.error === null ? 'source-card__poll' : 'source-card__poll source-card__poll--error'}>
          {pollResult.error === null
            ? `Получено ${pollResult.fetched} · отправлено ${pollResult.published} · пропущено ${pollResult.skipped}`
            : `Ошибка опроса: ${pollResult.error}`}
        </p>
      )}

      <div className="card__actions">
        <Toggle
          checked={source.enabled}
          disabled={busy !== null}
          onChange={handleToggle}
          label={source.enabled ? 'Выключить источник' : 'Включить источник'}
        />
        <select
          className="select"
          aria-label="Интервал опроса"
          value={String(source.intervalMinutes)}
          disabled={busy !== null}
          onChange={(event) => {
            void handleIntervalChange(event.target.value);
          }}
        >
          {intervals.map((minutes) => (
            <option key={minutes} value={String(minutes)}>
              {minutes} мин
            </option>
          ))}
        </select>
        <span className="spacer" />
        <button type="button" className="btn btn--sm" disabled={busy !== null} onClick={handlePoll}>
          {busy === 'poll' ? 'Опрос…' : 'Опросить'}
        </button>
        <button
          type="button"
          className="btn btn--sm btn--danger"
          disabled={busy !== null}
          onClick={() => setConfirmOpen(true)}
        >
          Удалить
        </button>
      </div>

      {confirmOpen && (
        <ConfirmDialog
          title="Удалить источник?"
          message={`Источник «${title}» и его маршруты будут удалены. Собранные посты тоже пропадут.`}
          pending={busy === 'delete'}
          onConfirm={() => void handleDelete()}
          onCancel={() => setConfirmOpen(false)}
        />
      )}
    </article>
  );
}

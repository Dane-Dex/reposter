import { useState } from 'react';
import type { FormEvent } from 'react';
import { api, errorMessage } from '../api';
import type { Channel, Source, Stats } from '../types';
import { SourceCard } from './SourceCard';
import { StatsBar } from './StatsBar';

interface SourcesTabProps {
  sources: Source[];
  channels: Channel[];
  stats: Stats;
  onReload: () => Promise<void>;
  onOpenSource: (id: number) => void;
  onError: (message: string) => void;
}

export function SourcesTab({ sources, channels, stats, onReload, onOpenSource, onError }: SourcesTabProps) {
  const [url, setUrl] = useState('');
  const [adding, setAdding] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = url.trim();
    if (value === '') {
      setFormError('Вставьте ссылку на источник.');
      return;
    }
    setAdding(true);
    setFormError(null);
    try {
      await api.createSource(value);
      setUrl('');
      await onReload();
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="stack">
      <StatsBar stats={stats} />

      <div className="composer-block">
        <form className="composer" onSubmit={handleSubmit}>
          <input
            className="input"
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="Ссылка на VK, Reddit или RSS"
            aria-label="Ссылка на источник"
            value={url}
            disabled={adding}
            onChange={(event) => setUrl(event.target.value)}
          />
          <button type="submit" className="btn btn--primary" disabled={adding}>
            {adding ? 'Добавляем…' : 'Добавить'}
          </button>
        </form>

        {formError !== null && <p className="inline-error">{formError}</p>}
        <p className="field__hint">
          Подойдёт ссылка на группу VK, сабреддит Reddit или RSS-ленту сайта: бот сам определит тип.
        </p>
      </div>

      {sources.length === 0 ? (
        <div className="empty">
          <strong>Пока нет источников</strong>
          Вставьте ссылку на группу VK, сабреддит Reddit или RSS-ленту — бот начнёт собирать оттуда
          посты.
        </div>
      ) : (
        <div className="list">
          {sources.map((source) => (
            <SourceCard
              key={source.id}
              source={source}
              channels={channels}
              onOpen={() => onOpenSource(source.id)}
              onReload={onReload}
              onError={onError}
            />
          ))}
        </div>
      )}
    </div>
  );
}

import { useState } from 'react';
import { api, errorMessage } from '../api';
import { formatInterval, formatRelative, kindLabel } from '../format';
import type { Channel, Source } from '../types';
import { Modal } from './Modal';
import { RouteCard } from './RouteCard';

interface SourceDetailProps {
  source: Source;
  channels: Channel[];
  onClose: () => void;
  onReload: () => Promise<void>;
  onError: (message: string) => void;
}

export function SourceDetail({ source, channels, onClose, onReload, onError }: SourceDetailProps) {
  const [selectedChannel, setSelectedChannel] = useState('');
  const [binding, setBinding] = useState(false);

  const boundChannelIds = new Set(source.routes.map((route) => route.channelId));
  const availableChannels = channels.filter((channel) => !boundChannelIds.has(channel.id));

  async function handleBind() {
    const channelId = Number(selectedChannel);
    if (!Number.isInteger(channelId) || channelId <= 0) {
      return;
    }
    setBinding(true);
    try {
      await api.createRoute(source.id, channelId);
      setSelectedChannel('');
      await onReload();
    } catch (error) {
      onError(errorMessage(error));
    } finally {
      setBinding(false);
    }
  }

  return (
    <Modal
      title={source.title ?? source.url}
      subtitle={`${kindLabel(source.kind)} · ${formatInterval(source.intervalMinutes)}`}
      onClose={onClose}
    >
      <div className="detail-info">
        <p className="detail-info__row">
          <span className="detail-info__label">Ссылка</span>
          <span className="detail-info__value">{source.url}</span>
        </p>
        <p className="detail-info__row">
          <span className="detail-info__label">Последний опрос</span>
          <span className="detail-info__value">{formatRelative(source.lastPolledAt)}</span>
        </p>
      </div>

      {source.lastError !== null && <p className="inline-error">Последняя ошибка: {source.lastError}</p>}

      <section className="detail-section">
        <h3 className="section-head__title">Привязки к каналам</h3>
        {source.routes.length === 0 ? (
          <div className="empty empty--compact">
            Каналов пока нет. Привяжите канал ниже — посты начнут уходить в него.
          </div>
        ) : (
          <div className="list">
            {source.routes.map((route) => (
              <RouteCard
                key={route.id}
                route={route}
                channel={channels.find((channel) => channel.id === route.channelId)}
                onReload={onReload}
                onError={onError}
              />
            ))}
          </div>
        )}
      </section>

      <section className="detail-section">
        <h3 className="section-head__title">Добавить канал</h3>
        {channels.length === 0 ? (
          <p className="field__hint">Сначала добавьте канал на вкладке «Каналы», затем вернитесь сюда.</p>
        ) : availableChannels.length === 0 ? (
          <p className="field__hint">Все каналы уже привязаны к этому источнику.</p>
        ) : (
          <div className="composer">
            <select
              className="select select--block"
              aria-label="Канал для привязки"
              value={selectedChannel}
              disabled={binding}
              onChange={(event) => setSelectedChannel(event.target.value)}
            >
              <option value="">Выберите канал</option>
              {availableChannels.map((channel) => (
                <option key={channel.id} value={String(channel.id)}>
                  {channel.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn--primary"
              disabled={selectedChannel === '' || binding}
              onClick={handleBind}
            >
              {binding ? 'Привязываем…' : 'Привязать'}
            </button>
          </div>
        )}
      </section>
    </Modal>
  );
}

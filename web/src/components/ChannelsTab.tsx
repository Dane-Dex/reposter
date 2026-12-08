import { useState } from 'react';
import type { FormEvent } from 'react';
import { api, errorMessage } from '../api';
import type { Channel } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface ChannelsTabProps {
  channels: Channel[];
  onReload: () => Promise<void>;
  onError: (message: string) => void;
}

export function ChannelsTab({ channels, onReload, onError }: ChannelsTabProps) {
  const [chatId, setChatId] = useState('');
  const [adding, setAdding] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Channel | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = chatId.trim();
    if (value === '') {
      setFormError('Укажите chatId канала.');
      return;
    }
    setAdding(true);
    setFormError(null);
    try {
      await api.createChannel(value);
      setChatId('');
      await onReload();
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setAdding(false);
    }
  }

  async function handleDelete() {
    if (pendingDelete === null) {
      return;
    }
    setDeleting(true);
    try {
      await api.deleteChannel(pendingDelete.id);
      setPendingDelete(null);
      await onReload();
    } catch (error) {
      setPendingDelete(null);
      onError(errorMessage(error));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="stack">
      <form className="stack" onSubmit={handleSubmit}>
        <label className="field">
          <span className="field__label">ID канала</span>
          <input
            className="input"
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="-1001234567890"
            value={chatId}
            disabled={adding}
            onChange={(event) => setChatId(event.target.value)}
          />
          <span className="field__hint">
            Бот должен быть администратором канала. ID выглядит как -100… и начинается с минуса.
          </span>
        </label>
        <button type="submit" className="btn btn--primary btn--block" disabled={adding}>
          {adding ? 'Добавляем…' : 'Добавить канал'}
        </button>
        {formError !== null && <p className="inline-error">{formError}</p>}
      </form>

      {channels.length === 0 ? (
        <div className="empty">
          <strong>Каналов пока нет</strong>
          Добавьте ID канала, в который бот будет перепостить посты. Не забудьте выдать боту права
          администратора.
        </div>
      ) : (
        <div className="list">
          {channels.map((channel) => (
            <article className="card channel-card" key={channel.id}>
              <div className="channel-card__info">
                <p className="channel-card__title">{channel.title}</p>
                <p className="channel-card__meta">
                  {channel.chatId}
                  {channel.username !== null ? ` · @${channel.username}` : ''}
                </p>
              </div>
              <button
                type="button"
                className="btn btn--sm btn--danger"
                onClick={() => setPendingDelete(channel)}
              >
                Удалить
              </button>
            </article>
          ))}
        </div>
      )}

      {pendingDelete !== null && (
        <ConfirmDialog
          title="Удалить канал?"
          message={`Канал «${pendingDelete.title}» и его маршруты будут удалены. Бот перестанет публиковать в него.`}
          pending={deleting}
          onConfirm={handleDelete}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}

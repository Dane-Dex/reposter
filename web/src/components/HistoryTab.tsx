import { useEffect, useState } from 'react';
import { api, errorMessage } from '../api';
import { formatAbsolute, formatRelative, statusLabel } from '../format';
import type { Post, PostStatus } from '../types';
import { IconExternal } from './icons';

const FILTERS: ReadonlyArray<{ id: PostStatus | 'all'; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'sent', label: 'Отправлено' },
  { id: 'skipped', label: 'Пропущено' },
  { id: 'failed', label: 'Ошибка' },
];

export function HistoryTab() {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<PostStatus | 'all'>('all');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getPosts(50)
      .then((list) => {
        if (!cancelled) {
          setPosts(list);
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setError(errorMessage(loadError));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const visiblePosts = (posts ?? []).filter(
    (post) => statusFilter === 'all' || post.status === statusFilter,
  );

  function refresh() {
    setReloadKey((key) => key + 1);
  }

  return (
    <div className="stack">
      <div className="section-head">
        <h2 className="section-head__title">Последние посты</h2>
        <button type="button" className="btn btn--sm btn--ghost" onClick={refresh} disabled={loading}>
          Обновить
        </button>
      </div>

      <div className="chips" role="group" aria-label="Фильтр по статусу">
        {FILTERS.map((filter) => (
          <button
            key={filter.id}
            type="button"
            className={statusFilter === filter.id ? 'chip chip--active' : 'chip'}
            aria-pressed={statusFilter === filter.id}
            onClick={() => setStatusFilter(filter.id)}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {loading && (
        <div className="loader">
          <span className="spinner" aria-hidden="true" />
          Загружаем историю…
        </div>
      )}

      {error !== null && (
        <div className="banner" role="alert">
          <span className="banner__text">{error}</span>
          <button type="button" className="btn btn--sm" onClick={refresh}>
            Повторить
          </button>
        </div>
      )}

      {!loading && error === null && visiblePosts.length === 0 && (
        <div className="empty">
          <strong>{statusFilter === 'all' ? 'История пуста' : 'Нет постов с этим статусом'}</strong>
          {statusFilter === 'all'
            ? 'Как только бот обработает первые посты, они появятся здесь.'
            : 'Попробуйте выбрать другой фильтр.'}
        </div>
      )}

      {visiblePosts.length > 0 && (
        <div className="list">
          {visiblePosts.map((post) => {
            const title = post.title !== null && post.title !== '' ? post.title : null;
            const text = post.text !== null && post.text !== '' ? post.text : null;
            const headline = title ?? text ?? 'Без текста';
            return (
              <article className="card post-card" key={post.id}>
                <div className="post-card__top">
                  <span className={`badge badge--${post.status}`}>{statusLabel(post.status)}</span>
                  <span className="post-card__time" title={formatAbsolute(post.createdAt)}>
                    {formatRelative(post.createdAt)}
                  </span>
                </div>
                <p className="post-card__headline">{headline}</p>
                {title !== null && text !== null && <p className="post-card__text">{text}</p>}
                <div className="post-card__bottom">
                  <span className="post-card__source">{post.sourceTitle}</span>
                  {post.url !== null && post.url !== '' && (
                    <a
                      className="post-card__link"
                      href={post.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Открыть
                      <IconExternal size={13} />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

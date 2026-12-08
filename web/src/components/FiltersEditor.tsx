import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { api, errorMessage } from '../api';
import { parseWords } from '../format';
import type { Replacement, Route, RouteFilters } from '../types';

interface ReplacementDraft {
  key: number;
  from: string;
  to: string;
  regex: boolean;
}

interface FiltersDraft {
  stopWords: string;
  requireWords: string;
  minTextLength: string;
  maxTextLength: string;
  onlyWithMedia: boolean;
  replacements: ReplacementDraft[];
}

function createDraft(route: Route, nextKey: { current: number }): FiltersDraft {
  return {
    stopWords: route.filters.stopWords.join(', '),
    requireWords: route.filters.requireWords.join(', '),
    minTextLength: String(route.filters.minTextLength),
    maxTextLength: String(route.filters.maxTextLength),
    onlyWithMedia: route.filters.onlyWithMedia,
    replacements: route.replacements.map((replacement) => {
      const key = nextKey.current;
      nextKey.current += 1;
      return { key, from: replacement.from, to: replacement.to, regex: replacement.regex };
    }),
  };
}

interface FiltersEditorProps {
  route: Route;
  onReload: () => Promise<void>;
}

export function FiltersEditor({ route, onReload }: FiltersEditorProps) {
  const nextKey = useRef(0);
  const [draft, setDraft] = useState<FiltersDraft>(() => createDraft(route, nextKey));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateReplacement(key: number, patch: Partial<ReplacementDraft>) {
    setDraft((previous) => ({
      ...previous,
      replacements: previous.replacements.map((replacement) =>
        replacement.key === key ? { ...replacement, ...patch } : replacement,
      ),
    }));
  }

  function addReplacement() {
    const key = nextKey.current;
    nextKey.current += 1;
    setDraft((previous) => ({
      ...previous,
      replacements: [...previous.replacements, { key, from: '', to: '', regex: false }],
    }));
  }

  function removeReplacement(key: number) {
    setDraft((previous) => ({
      ...previous,
      replacements: previous.replacements.filter((replacement) => replacement.key !== key),
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const min = draft.minTextLength.trim() === '' ? 0 : Number(draft.minTextLength);
    const max = draft.maxTextLength.trim() === '' ? 4096 : Number(draft.maxTextLength);
    if (!Number.isFinite(min) || min < 0) {
      setError('Минимальная длина — число от 0.');
      return;
    }
    if (!Number.isFinite(max) || max < 1) {
      setError('Максимальная длина — положительное число.');
      return;
    }
    if (max < min) {
      setError('Максимальная длина не может быть меньше минимальной.');
      return;
    }

    const filters: RouteFilters = {
      stopWords: parseWords(draft.stopWords),
      requireWords: parseWords(draft.requireWords),
      minTextLength: Math.round(min),
      maxTextLength: Math.round(max),
      onlyWithMedia: draft.onlyWithMedia,
    };
    const replacements: Replacement[] = draft.replacements
      .filter((replacement) => replacement.from.trim() !== '')
      .map((replacement) => ({
        from: replacement.from.trim(),
        to: replacement.to,
        regex: replacement.regex,
      }));

    setSaving(true);
    setError(null);
    try {
      await api.patchRoute(route.id, { filters, replacements });
      await onReload();
    } catch (submitError) {
      setError(errorMessage(submitError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="filters" onSubmit={handleSubmit}>
      <div className="filters__grid">
        <label className="field">
          <span className="field__label">Стоп-слова</span>
          <input
            className="input input--sm"
            value={draft.stopWords}
            placeholder="реклама, промокод"
            onChange={(event) => setDraft((previous) => ({ ...previous, stopWords: event.target.value }))}
          />
          <span className="field__hint">Через запятую. Пост с любым из слов пропускается.</span>
        </label>
        <label className="field">
          <span className="field__label">Обязательные слова</span>
          <input
            className="input input--sm"
            value={draft.requireWords}
            placeholder="новости"
            onChange={(event) => setDraft((previous) => ({ ...previous, requireWords: event.target.value }))}
          />
          <span className="field__hint">Хотя бы одно из слов должно быть в тексте.</span>
        </label>
      </div>

      <div className="filters__grid">
        <label className="field">
          <span className="field__label">Мин. длина</span>
          <input
            className="input input--sm"
            inputMode="numeric"
            value={draft.minTextLength}
            onChange={(event) => setDraft((previous) => ({ ...previous, minTextLength: event.target.value }))}
          />
        </label>
        <label className="field">
          <span className="field__label">Макс. длина</span>
          <input
            className="input input--sm"
            inputMode="numeric"
            value={draft.maxTextLength}
            onChange={(event) => setDraft((previous) => ({ ...previous, maxTextLength: event.target.value }))}
          />
        </label>
      </div>

      <label className="checkbox">
        <input
          type="checkbox"
          checked={draft.onlyWithMedia}
          onChange={(event) => setDraft((previous) => ({ ...previous, onlyWithMedia: event.target.checked }))}
        />
        <span>Только посты с медиа</span>
      </label>

      <div className="replacements">
        <div className="replacements__head">
          <span className="field__label">Замены</span>
          <button type="button" className="btn btn--sm btn--ghost" onClick={addReplacement}>
            Добавить замену
          </button>
        </div>

        {draft.replacements.length === 0 ? (
          <p className="field__hint">Замен пока нет. Например, можно вырезать слово «промокод».</p>
        ) : (
          <div className="replacements__list">
            {draft.replacements.map((replacement) => (
              <div className="replacement" key={replacement.key}>
                <div className="replacement__fields">
                  <input
                    className="input input--sm"
                    value={replacement.from}
                    placeholder="Найти"
                    aria-label="Что заменить"
                    onChange={(event) => updateReplacement(replacement.key, { from: event.target.value })}
                  />
                  <span className="replacement__arrow" aria-hidden="true">
                    →
                  </span>
                  <input
                    className="input input--sm"
                    value={replacement.to}
                    placeholder="Заменить на"
                    aria-label="На что заменить"
                    onChange={(event) => updateReplacement(replacement.key, { to: event.target.value })}
                  />
                </div>
                <div className="replacement__row">
                  <label className="checkbox checkbox--sm">
                    <input
                      type="checkbox"
                      checked={replacement.regex}
                      onChange={(event) => updateReplacement(replacement.key, { regex: event.target.checked })}
                    />
                    <span>regex</span>
                  </label>
                  <button
                    type="button"
                    className="btn btn--sm btn--danger"
                    onClick={() => removeReplacement(replacement.key)}
                  >
                    Удалить
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {error !== null && <p className="inline-error">{error}</p>}

      <div className="filters__footer">
        <button type="submit" className="btn btn--primary" disabled={saving}>
          {saving ? 'Сохраняем…' : 'Сохранить фильтры'}
        </button>
      </div>
    </form>
  );
}

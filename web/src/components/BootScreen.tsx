interface BootScreenProps {
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export function BootScreen({ loading, error, onRetry }: BootScreenProps) {
  if (loading) {
    return (
      <main className="screen">
        <span className="spinner" aria-hidden="true" />
        <p className="screen__text">Загружаем данные…</p>
      </main>
    );
  }

  return (
    <main className="screen">
      <h1 className="screen__title">Не удалось загрузить</h1>
      <p className="screen__text">{error ?? 'Сервер не ответил на запрос.'}</p>
      <button type="button" className="btn btn--primary" onClick={onRetry}>
        Повторить
      </button>
    </main>
  );
}

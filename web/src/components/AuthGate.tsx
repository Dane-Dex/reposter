import { IconChannels } from './icons';

export function AuthGate() {
  return (
    <main className="gate">
      <span className="gate__icon" aria-hidden="true">
        <IconChannels size={30} />
      </span>
      <h1 className="gate__title">Откройте приложение из Telegram</h1>
      <p className="gate__text">
        Это Mini App бота-перепостера: он собирает посты из VK, Reddit и RSS и публикует их в ваши
        Telegram-каналы. Запустите его кнопкой в боте — без Telegram сессия недоступна.
      </p>
      <p className="gate__note">
        В обычном браузере приложение тоже откроется, но только при действующей сессии Telegram
        (валидный initData).
      </p>
    </main>
  );
}

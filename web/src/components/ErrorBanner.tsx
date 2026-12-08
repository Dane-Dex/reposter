import { IconClose } from './icons';

interface ErrorBannerProps {
  message: string;
  onDismiss: () => void;
}

export function ErrorBanner({ message, onDismiss }: ErrorBannerProps) {
  return (
    <div className="banner" role="alert">
      <span className="banner__text">{message}</span>
      <button type="button" className="banner__close" onClick={onDismiss} aria-label="Скрыть сообщение">
        <IconClose size={14} />
      </button>
    </div>
  );
}

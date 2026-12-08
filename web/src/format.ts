import type { PostStatus, SourceKind } from './types';

const KIND_LABELS: Record<SourceKind, string> = {
  vk: 'VK',
  reddit: 'Reddit',
  rss: 'RSS',
};

const STATUS_LABELS: Record<PostStatus, string> = {
  sent: 'Отправлено',
  skipped: 'Пропущено',
  failed: 'Ошибка',
};

export function kindLabel(kind: SourceKind): string {
  return KIND_LABELS[kind];
}

export function statusLabel(status: PostStatus): string {
  return STATUS_LABELS[status];
}

export function formatInterval(minutes: number): string {
  return `каждые ${minutes} мин`;
}

function plural(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) {
    return one;
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return few;
  }
  return many;
}

function formatDate(iso: string): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) {
    return 'неизвестно';
  }
  return new Date(time).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatRelative(iso: string | null): string {
  if (iso === null || iso === '') {
    return 'ещё не было';
  }
  const time = Date.parse(iso);
  if (Number.isNaN(time)) {
    return 'неизвестно';
  }

  const diff = Date.now() - time;
  if (diff < 0) {
    return 'только что';
  }

  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) {
    return 'только что';
  }
  if (minutes < 60) {
    return `${minutes} ${plural(minutes, 'минуту', 'минуты', 'минут')} назад`;
  }

  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours} ${plural(hours, 'час', 'часа', 'часов')} назад`;
  }

  const days = Math.floor(hours / 24);
  if (days === 1) {
    return 'вчера';
  }
  if (days < 30) {
    return `${days} ${plural(days, 'день', 'дня', 'дней')} назад`;
  }
  return formatDate(iso);
}

export function formatAbsolute(iso: string | null): string {
  if (iso === null || iso === '') {
    return 'Ещё не опрашивался';
  }
  const time = Date.parse(iso);
  if (Number.isNaN(time)) {
    return 'Неизвестное время';
  }
  return new Date(time).toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function parseWords(value: string): string[] {
  const words = value
    .split(',')
    .map((word) => word.trim())
    .filter((word) => word !== '');
  return Array.from(new Set(words));
}

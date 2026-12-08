import 'dotenv/config'

function env(name: string, fallback = ''): string {
  const value = process.env[name]
  return value === undefined || value.trim() === '' ? fallback : value.trim()
}

export const config = {
  botToken: env('BOT_TOKEN'),
  adminIds: env('ADMIN_IDS')
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((id) => Number.isSafeInteger(id) && id > 0),
  publicUrl: env('PUBLIC_URL').replace(/\/+$/, ''),
  port: Number(env('PORT', '8080')),
  dbPath: env('DB_PATH', 'data/reposter.db'),
  webhookUrl: env('WEBHOOK_URL').replace(/\/+$/, ''),
  webhookSecret: env('WEBHOOK_SECRET', 'change-me'),
  vkToken: env('VK_TOKEN'),
  redditClientId: env('REDDIT_CLIENT_ID'),
  redditClientSecret: env('REDDIT_CLIENT_SECRET'),
  redditUserAgent: env('REDDIT_USER_AGENT', 'reposter/0.1'),
  pollTickMs: Math.max(15, Number(env('POLL_TICK_SECONDS', '60'))) * 1000,
  devUserId: Number(env('DEV_USER_ID', '0')) || 0,
}

export function assertConfig(): void {
  if (!config.botToken) {
    throw new Error('BOT_TOKEN не задан. Скопируйте .env.example в .env и заполните его.')
  }
  if (config.adminIds.length === 0) {
    throw new Error('ADMIN_IDS пуст. Укажите свой Telegram user id, иначе Mini App будет закрыт.')
  }
}

export function isAdmin(userId: number): boolean {
  return config.adminIds.includes(userId)
}

export interface Env {
  DB: D1Database
  BOT_TOKEN: string
  ADMIN_IDS: string
  WEBHOOK_SECRET?: string
  VK_TOKEN?: string
  REDDIT_CLIENT_ID?: string
  REDDIT_CLIENT_SECRET?: string
  REDDIT_USER_AGENT?: string
}

export interface Config {
  botToken: string
  adminIds: number[]
  webhookSecret: string
  vkToken: string
  redditClientId: string
  redditClientSecret: string
  redditUserAgent: string
}

export function configFrom(env: Env): Config {
  const adminIds = (env.ADMIN_IDS ?? '')
    .split(',')
    .map((part) => Number(part.trim()))
    .filter((id) => Number.isSafeInteger(id) && id > 0)

  return {
    botToken: env.BOT_TOKEN ?? '',
    adminIds,
    webhookSecret: env.WEBHOOK_SECRET ?? '',
    vkToken: env.VK_TOKEN ?? '',
    redditClientId: env.REDDIT_CLIENT_ID ?? '',
    redditClientSecret: env.REDDIT_CLIENT_SECRET ?? '',
    redditUserAgent: env.REDDIT_USER_AGENT ?? 'reposter/0.1',
  }
}

export function isAdmin(cfg: Config, userId: number): boolean {
  return cfg.adminIds.includes(userId)
}

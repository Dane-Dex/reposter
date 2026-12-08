import { createHmac, timingSafeEqual } from 'node:crypto'

export interface TelegramUser {
  id: number
  first_name?: string
  username?: string
}

const MAX_AGE_SECONDS = 86_400

/**
 * Validates the raw `window.Telegram.WebApp.initData` string.
 *
 * Telegram signs it with HMAC-SHA256 where the key is itself an HMAC of the
 * bot token under the constant "WebAppData". Anything that fails the check
 * must be rejected: `initDataUnsafe` on the client proves nothing.
 */
export function verifyInitData(
  initData: string,
  botToken: string,
  maxAgeSeconds = MAX_AGE_SECONDS,
): TelegramUser | null {
  if (!initData || !botToken) return null

  const params = new URLSearchParams(initData)
  const hash = params.get('hash')
  if (!hash) return null

  params.delete('hash')

  const dataCheckString = [...params.entries()]
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join('\n')

  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest()
  const computed = createHmac('sha256', secret).update(dataCheckString).digest('hex')

  const given = Buffer.from(hash, 'hex')
  const expected = Buffer.from(computed, 'hex')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null

  const authDate = Number(params.get('auth_date'))
  if (!Number.isFinite(authDate)) return null
  if (Date.now() / 1000 - authDate > maxAgeSeconds) return null

  const rawUser = params.get('user')
  if (!rawUser) return null

  try {
    const user = JSON.parse(rawUser) as Partial<TelegramUser>
    if (typeof user.id !== 'number') return null
    return { id: user.id, first_name: user.first_name, username: user.username }
  } catch {
    return null
  }
}

/** Builds a signed initData string. Used by tests and local development. */
export function signInitData(user: TelegramUser, botToken: string, authDate = Math.floor(Date.now() / 1000)): string {
  const params = new URLSearchParams({
    auth_date: String(authDate),
    query_id: 'AAtest',
    user: JSON.stringify(user),
  })

  const dataCheckString = [...params.entries()]
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join('\n')

  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest()
  const hash = createHmac('sha256', secret).update(dataCheckString).digest('hex')

  params.set('hash', hash)
  return params.toString()
}

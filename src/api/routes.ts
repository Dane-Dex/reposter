import type { FastifyInstance } from 'fastify'
import type { Api } from 'grammy'

import { config, isAdmin } from '../config.js'
import type { DB } from '../db/index.js'
import { log } from '../lib/logger.js'
import {
  parseFilters,
  parseReplacements,
  type ChannelRow,
  type FilterSettings,
  type Replacement,
  type RouteRow,
  type SourceRow,
} from '../model/types.js'
import type { Poller } from '../scheduler/poller.js'
import { describeError } from '../sources/http.js'
import { detectAdapter } from '../sources/index.js'
import { verifyInitData, type TelegramUser } from './auth.js'

declare module 'fastify' {
  interface FastifyRequest {
    tgUser: TelegramUser | null
  }
}

export interface ApiDeps {
  db: DB
  api: Api
  poller: Poller
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function asInt(value: unknown, min: number, max: number): number | null {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed)) return null
  const integer = Math.trunc(parsed)
  if (integer < min || integer > max) return null
  return integer
}

function routeDto(row: RouteRow) {
  return {
    id: row.id,
    channelId: row.channel_id,
    enabled: row.enabled === 1,
    filters: parseFilters(row.filters),
    replacements: parseReplacements(row.replacements),
  }
}

function sourceDto(row: SourceRow, routes: RouteRow[]) {
  return {
    id: row.id,
    kind: row.kind,
    url: row.url,
    externalId: row.external_id,
    title: row.title,
    enabled: row.enabled === 1,
    intervalMinutes: row.interval_minutes,
    cursor: row.cursor,
    lastPolledAt: row.last_polled_at,
    lastError: row.last_error,
    createdAt: row.created_at,
    routes: routes.map(routeDto),
  }
}

function channelDto(row: ChannelRow) {
  return {
    id: row.id,
    chatId: row.chat_id,
    title: row.title,
    username: row.username,
    createdAt: row.created_at,
  }
}

function normalizeFilters(input: unknown): FilterSettings | null {
  if (typeof input !== 'object' || input === null) return null
  const raw = input as Record<string, unknown>
  const words = (value: unknown): string[] =>
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : []

  return {
    stopWords: words(raw.stopWords),
    requireWords: words(raw.requireWords),
    minTextLength: asInt(raw.minTextLength, 0, 1_000_000) ?? 0,
    maxTextLength: asInt(raw.maxTextLength, 1, 1_000_000) ?? 4096,
    onlyWithMedia: raw.onlyWithMedia === true,
  }
}

function normalizeReplacements(input: unknown): Replacement[] | null {
  if (!Array.isArray(input)) return null
  const result: Replacement[] = []
  for (const item of input) {
    if (typeof item !== 'object' || item === null) continue
    const raw = item as Record<string, unknown>
    const from = typeof raw.from === 'string' ? raw.from : ''
    if (!from) continue
    result.push({
      from,
      to: typeof raw.to === 'string' ? raw.to : '',
      regex: raw.regex === true,
    })
  }
  return result
}

export async function registerApi(app: FastifyInstance, deps: ApiDeps): Promise<void> {
  const { db, api, poller } = deps

  app.decorateRequest('tgUser', null)

  app.addHook('preHandler', async (request, reply) => {
    const path = request.url.split('?')[0] ?? ''
    if (!path.startsWith('/api/') || path === '/api/health') return

    const header = request.headers['x-init-data']
    const initData = Array.isArray(header) ? header[0] : header

    if (!initData) {
      // Local development: pretend to be the admin so the UI works in a browser.
      if (config.devUserId > 0 && process.env.NODE_ENV !== 'production') {
        request.tgUser = { id: config.devUserId }
        return
      }
      return reply.code(401).send({ error: 'Откройте приложение из Telegram' })
    }

    const user = verifyInitData(initData, config.botToken)
    if (!user) {
      return reply.code(401).send({ error: 'Подпись initData не прошла проверку' })
    }
    if (!isAdmin(user.id)) {
      return reply.code(403).send({ error: 'Доступ только для администратора' })
    }

    request.tgUser = user
  })

  app.get('/api/health', async () => ({ ok: true }))

  app.get('/api/state', async (request) => {
    const channels = db.prepare('SELECT * FROM channels ORDER BY id').all() as ChannelRow[]
    const sources = db.prepare('SELECT * FROM sources ORDER BY id DESC').all() as SourceRow[]
    const routes = db.prepare('SELECT * FROM routes ORDER BY id').all() as RouteRow[]

    const bySource = new Map<number, RouteRow[]>()
    for (const route of routes) {
      const list = bySource.get(route.source_id) ?? []
      list.push(route)
      bySource.set(route.source_id, list)
    }

    const count = (sql: string, ...params: unknown[]): number => {
      const row = db.prepare(sql).get(...params) as { n: number } | undefined
      return row?.n ?? 0
    }

    const since = new Date(Date.now() - 86_400_000).toISOString()

    return {
      me: request.tgUser
        ? {
            id: request.tgUser.id,
            firstName: request.tgUser.first_name ?? null,
            username: request.tgUser.username ?? null,
          }
        : null,
      channels: channels.map(channelDto),
      sources: sources.map((row) => sourceDto(row, bySource.get(row.id) ?? [])),
      stats: {
        sources: sources.length,
        channels: channels.length,
        posts: count('SELECT COUNT(*) AS n FROM posts'),
        sent: count("SELECT COUNT(*) AS n FROM deliveries WHERE status = 'sent'"),
        failed: count("SELECT COUNT(*) AS n FROM deliveries WHERE status = 'failed'"),
        sentLast24h: count(
          "SELECT COUNT(*) AS n FROM deliveries WHERE status = 'sent' AND created_at > ?",
          since,
        ),
      },
    }
  })

  app.post('/api/channels', async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>
    const chatId = asString(body.chatId)
    if (!chatId) return reply.code(400).send({ error: 'Укажите chatId канала' })

    const exists = db.prepare('SELECT id FROM channels WHERE chat_id = ?').get(chatId)
    if (exists) return reply.code(400).send({ error: 'Этот канал уже добавлен' })

    try {
      const chat = await api.getChat(chatId)
      const title = 'title' in chat ? (chat.title ?? null) : null
      const username = 'username' in chat ? (chat.username ?? null) : null

      const result = db
        .prepare('INSERT INTO channels (chat_id, title, username) VALUES (?, ?, ?)')
        .run(chatId, title, username)

      const row = db.prepare('SELECT * FROM channels WHERE id = ?').get(result.lastInsertRowid) as ChannelRow
      return channelDto(row)
    } catch (error) {
      return reply.code(400).send({
        error: `Telegram не отдал канал: ${describeError(error)}. Бот должен быть админом канала.`,
      })
    }
  })

  app.delete<{ Params: { id: string } }>('/api/channels/:id', async (request, reply) => {
    const id = asInt(request.params.id, 1, Number.MAX_SAFE_INTEGER)
    if (!id) return reply.code(400).send({ error: 'Некорректный id' })

    const result = db.prepare('DELETE FROM channels WHERE id = ?').run(id)
    if (result.changes === 0) return reply.code(404).send({ error: 'Канал не найден' })
    return reply.code(204).send()
  })

  app.post('/api/sources', async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>
    const url = asString(body.url)
    if (!url) return reply.code(400).send({ error: 'Вставьте ссылку на источник' })

    const adapter = detectAdapter(url)

    try {
      const parsed = await adapter.parse(url)

      const exists = db
        .prepare('SELECT id FROM sources WHERE kind = ? AND external_id = ?')
        .get(parsed.kind, parsed.externalId)
      if (exists) return reply.code(400).send({ error: 'Этот источник уже добавлен' })

      const result = db
        .prepare(
          `INSERT INTO sources (kind, url, external_id, title, interval_minutes)
           VALUES (?, ?, ?, ?, 15)`,
        )
        .run(parsed.kind, parsed.url, parsed.externalId, parsed.title ?? null)

      const row = db.prepare('SELECT * FROM sources WHERE id = ?').get(result.lastInsertRowid) as SourceRow
      log.info(`добавлен источник ${row.id}: ${row.kind} ${row.external_id}`)
      return sourceDto(row, [])
    } catch (error) {
      return reply.code(400).send({ error: describeError(error) })
    }
  })

  app.patch<{ Params: { id: string } }>('/api/sources/:id', async (request, reply) => {
    const id = asInt(request.params.id, 1, Number.MAX_SAFE_INTEGER)
    if (!id) return reply.code(400).send({ error: 'Некорректный id' })

    const row = db.prepare('SELECT * FROM sources WHERE id = ?').get(id) as SourceRow | undefined
    if (!row) return reply.code(404).send({ error: 'Источник не найден' })

    const body = (request.body ?? {}) as Record<string, unknown>
    const enabled = typeof body.enabled === 'boolean' ? (body.enabled ? 1 : 0) : row.enabled
    const interval = asInt(body.intervalMinutes, 5, 1440) ?? row.interval_minutes

    db.prepare('UPDATE sources SET enabled = ?, interval_minutes = ? WHERE id = ?').run(enabled, interval, id)

    const updated = db.prepare('SELECT * FROM sources WHERE id = ?').get(id) as SourceRow
    const routes = db.prepare('SELECT * FROM routes WHERE source_id = ?').all(id) as RouteRow[]
    return sourceDto(updated, routes)
  })

  app.delete<{ Params: { id: string } }>('/api/sources/:id', async (request, reply) => {
    const id = asInt(request.params.id, 1, Number.MAX_SAFE_INTEGER)
    if (!id) return reply.code(400).send({ error: 'Некорректный id' })

    const result = db.prepare('DELETE FROM sources WHERE id = ?').run(id)
    if (result.changes === 0) return reply.code(404).send({ error: 'Источник не найден' })
    return reply.code(204).send()
  })

  app.post<{ Params: { id: string } }>('/api/sources/:id/poll', async (request, reply) => {
    const id = asInt(request.params.id, 1, Number.MAX_SAFE_INTEGER)
    if (!id) return reply.code(400).send({ error: 'Некорректный id' })

    const outcome = await poller.pollSource(id)
    return outcome
  })

  app.post('/api/routes', async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>
    const sourceId = asInt(body.sourceId, 1, Number.MAX_SAFE_INTEGER)
    const channelId = asInt(body.channelId, 1, Number.MAX_SAFE_INTEGER)

    if (!sourceId || !channelId) return reply.code(400).send({ error: 'Нужны sourceId и channelId' })

    const source = db.prepare('SELECT id FROM sources WHERE id = ?').get(sourceId)
    if (!source) return reply.code(404).send({ error: 'Источник не найден' })

    const channel = db.prepare('SELECT id FROM channels WHERE id = ?').get(channelId)
    if (!channel) return reply.code(404).send({ error: 'Канал не найден' })

    const exists = db
      .prepare('SELECT id FROM routes WHERE source_id = ? AND channel_id = ?')
      .get(sourceId, channelId)
    if (exists) return reply.code(400).send({ error: 'Такая связка уже есть' })

    const result = db
      .prepare('INSERT INTO routes (source_id, channel_id) VALUES (?, ?)')
      .run(sourceId, channelId)

    const row = db.prepare('SELECT * FROM routes WHERE id = ?').get(result.lastInsertRowid) as RouteRow
    return routeDto(row)
  })

  app.patch<{ Params: { id: string } }>('/api/routes/:id', async (request, reply) => {
    const id = asInt(request.params.id, 1, Number.MAX_SAFE_INTEGER)
    if (!id) return reply.code(400).send({ error: 'Некорректный id' })

    const row = db.prepare('SELECT * FROM routes WHERE id = ?').get(id) as RouteRow | undefined
    if (!row) return reply.code(404).send({ error: 'Связка не найдена' })

    const body = (request.body ?? {}) as Record<string, unknown>

    const enabled = typeof body.enabled === 'boolean' ? (body.enabled ? 1 : 0) : row.enabled
    const filters = body.filters === undefined ? row.filters : JSON.stringify(normalizeFilters(body.filters) ?? parseFilters(row.filters))
    const replacements =
      body.replacements === undefined
        ? row.replacements
        : JSON.stringify(normalizeReplacements(body.replacements) ?? parseReplacements(row.replacements))

    db.prepare('UPDATE routes SET enabled = ?, filters = ?, replacements = ? WHERE id = ?').run(
      enabled,
      filters,
      replacements,
      id,
    )

    const updated = db.prepare('SELECT * FROM routes WHERE id = ?').get(id) as RouteRow
    return routeDto(updated)
  })

  app.delete<{ Params: { id: string } }>('/api/routes/:id', async (request, reply) => {
    const id = asInt(request.params.id, 1, Number.MAX_SAFE_INTEGER)
    if (!id) return reply.code(400).send({ error: 'Некорректный id' })

    const result = db.prepare('DELETE FROM routes WHERE id = ?').run(id)
    if (result.changes === 0) return reply.code(404).send({ error: 'Связка не найдена' })
    return reply.code(204).send()
  })

  app.get('/api/posts', async (request) => {
    const query = request.query as Record<string, unknown>
    const limit = asInt(query.limit, 1, 200) ?? 50
    const sourceId = asInt(query.sourceId, 1, Number.MAX_SAFE_INTEGER)

    const rows = db
      .prepare(
        `SELECT p.id,
                p.source_id                AS sourceId,
                COALESCE(s.title, s.url)   AS sourceTitle,
                p.title                    AS title,
                p.url                      AS url,
                p.text                     AS text,
                p.fetched_at               AS createdAt,
                COALESCE(
                  (SELECT d.status FROM deliveries d
                    WHERE d.post_id = p.id
                    ORDER BY CASE d.status WHEN 'sent' THEN 0 WHEN 'failed' THEN 1 ELSE 2 END
                    LIMIT 1),
                  'pending'
                ) AS status
           FROM posts p
           LEFT JOIN sources s ON s.id = p.source_id
          WHERE (? IS NULL OR p.source_id = ?)
          ORDER BY p.fetched_at DESC
          LIMIT ?`,
      )
      .all(sourceId, sourceId, limit)

    return rows
  })
}

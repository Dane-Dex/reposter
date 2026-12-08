import type { Api } from 'grammy'

import { config } from '../config.js'
import type { DB } from '../db/index.js'
import { log } from '../lib/logger.js'
import {
  parseFilters,
  parseReplacements,
  type ChannelRow,
  type RawPost,
  type RouteRow,
  type SourceRow,
} from '../model/types.js'
import { checkFilters } from '../pipeline/filters.js'
import { applyReplacements, tidyWhitespace } from '../pipeline/replace.js'
import { publishPost } from '../publish/telegram.js'
import { describeError } from '../sources/http.js'
import { fetchForSource } from '../sources/index.js'

export interface PollOutcome {
  fetched: number
  published: number
  skipped: number
  error: string | null
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Telegram allows about 20 messages a minute per channel; keep a small gap. */
const SEND_GAP_MS = 300

/** Keeps the database from growing forever on a busy feed. */
const RETENTION_DAYS = 90

export class Poller {
  private timer: NodeJS.Timeout | null = null
  private busy = false
  private stopped = false

  constructor(
    private readonly api: Api,
    private readonly db: DB,
  ) {}

  start(): void {
    if (this.timer) return
    this.stopped = false
    this.timer = setInterval(() => void this.tick(), config.pollTickMs)
    void this.tick()
    log.info(`поллер запущен, тик ${config.pollTickMs / 1000} с`)
  }

  stop(): void {
    this.stopped = true
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  /** Called on boot: drops posts older than the retention window. */
  prune(): void {
    const cutoff = new Date(Date.now() - RETENTION_DAYS * 86_400_000).toISOString()
    const result = this.db.prepare('DELETE FROM posts WHERE fetched_at < ?').run(cutoff)
    if (result.changes > 0) log.info(`удалено старых постов: ${result.changes}`)
  }

  private async tick(): Promise<void> {
    if (this.busy || this.stopped) return
    this.busy = true
    try {
      for (const source of this.dueSources()) {
        if (this.stopped) break
        await this.pollSource(source.id)
      }
    } catch (error) {
      log.error('тик поллера упал', error)
    } finally {
      this.busy = false
    }
  }

  private dueSources(): SourceRow[] {
    const rows = this.db.prepare('SELECT * FROM sources WHERE enabled = 1').all() as SourceRow[]
    const now = Date.now()
    return rows.filter((row) => {
      if (!row.last_polled_at) return true
      const last = Date.parse(row.last_polled_at)
      if (Number.isNaN(last)) return true
      return now - last >= row.interval_minutes * 60_000
    })
  }

  async pollSource(sourceId: number): Promise<PollOutcome> {
    const source = this.db.prepare('SELECT * FROM sources WHERE id = ?').get(sourceId) as
      | SourceRow
      | undefined

    if (!source) return { fetched: 0, published: 0, skipped: 0, error: 'источник не найден' }

    let posts: RawPost[]
    try {
      posts = await fetchForSource(source)
    } catch (error) {
      const message = describeError(error)
      this.markPolled(source.id, message, source.cursor)
      log.warn(`источник ${source.id} (${source.kind}) не прочитан: ${message}`)
      return { fetched: 0, published: 0, skipped: 0, error: message }
    }

    const priming = source.cursor === null
    const routes = this.db
      .prepare('SELECT * FROM routes WHERE source_id = ? AND enabled = 1')
      .all(source.id) as RouteRow[]

    let published = 0
    let skipped = 0
    let newest = source.cursor

    // Oldest first keeps the channel order natural.
    const sorted = [...posts].sort((a, b) =>
      (a.publishedAt ?? '').localeCompare(b.publishedAt ?? ''),
    )

    for (const post of sorted) {
      if (!post.publishedAt && newest === null) {
        // Nothing to anchor the cursor on yet; the first dated post fixes it.
      } else if (post.publishedAt && (!newest || post.publishedAt > newest)) {
        newest = post.publishedAt
      }

      const postId = this.storePost(source.id, post)
      if (postId === null) continue

      if (priming) {
        // The first read only remembers what already exists.
        for (const route of routes) {
          this.recordDelivery(postId, route.id, 'skipped', 'первый запуск источника', null)
        }
        skipped += 1
        continue
      }

      if (routes.length === 0) {
        skipped += 1
        continue
      }

      for (const route of routes) {
        const prepared = this.transform(post, route)
        const reason = checkFilters(prepared, parseFilters(route.filters))

        if (reason) {
          this.recordDelivery(postId, route.id, 'skipped', reason, null)
          skipped += 1
          continue
        }

        const chatId = this.chatId(route.channel_id)
        if (!chatId) {
          this.recordDelivery(postId, route.id, 'failed', 'канал удалён', null)
          skipped += 1
          continue
        }

        try {
          const messageId = await publishPost(this.api, chatId, prepared)
          this.recordDelivery(postId, route.id, 'sent', null, messageId)
          published += 1
        } catch (error) {
          const message = describeError(error)
          this.recordDelivery(postId, route.id, 'failed', message, null)
          log.warn(`пост ${postId} в канал ${chatId} не ушёл: ${message}`)
        }

        await sleep(SEND_GAP_MS)
      }
    }

    this.markPolled(source.id, null, newest ?? new Date().toISOString())
    log.info(`источник ${source.id}: получено ${posts.length}, отправлено ${published}, пропущено ${skipped}`)

    return { fetched: posts.length, published, skipped, error: null }
  }

  private transform(post: RawPost, route: RouteRow): RawPost {
    const replacements = parseReplacements(route.replacements)
    if (replacements.length === 0) return post
    return {
      ...post,
      title: post.title ? tidyWhitespace(applyReplacements(post.title, replacements)) : post.title,
      text: post.text ? tidyWhitespace(applyReplacements(post.text, replacements)) : post.text,
    }
  }

  /** Returns the new row id, or null when this post was already stored. */
  private storePost(sourceId: number, post: RawPost): number | null {
    const result = this.db
      .prepare(
        `INSERT OR IGNORE INTO posts (source_id, external_id, url, title, text, media, published_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        sourceId,
        post.externalId,
        post.url ?? null,
        post.title ?? null,
        post.text ?? null,
        JSON.stringify(post.media),
        post.publishedAt ?? null,
      )

    if (result.changes === 0) return null

    const row = this.db
      .prepare('SELECT id FROM posts WHERE source_id = ? AND external_id = ?')
      .get(sourceId, post.externalId) as { id: number } | undefined

    return row?.id ?? null
  }

  private chatId(channelId: number): string | null {
    const channel = this.db.prepare('SELECT * FROM channels WHERE id = ?').get(channelId) as
      | ChannelRow
      | undefined
    return channel?.chat_id ?? null
  }

  private recordDelivery(
    postId: number,
    routeId: number,
    status: 'sent' | 'skipped' | 'failed',
    reason: string | null,
    messageId: number | null,
  ): void {
    this.db
      .prepare(
        'INSERT INTO deliveries (post_id, route_id, status, reason, message_id) VALUES (?, ?, ?, ?, ?)',
      )
      .run(postId, routeId, status, reason, messageId)
  }

  private markPolled(sourceId: number, error: string | null, cursor: string | null): void {
    this.db
      .prepare('UPDATE sources SET last_polled_at = ?, last_error = ?, cursor = ? WHERE id = ?')
      .run(new Date().toISOString(), error, cursor, sourceId)
  }
}

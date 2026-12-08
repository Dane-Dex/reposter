import type { Api } from 'grammy'

import { all, first, run } from './db'
import type { Config } from './env'
import {
  parseFilters,
  parseReplacements,
  type ChannelRow,
  type RawPost,
  type RouteRow,
  type SourceRow,
} from './model/types'
import { checkFilters } from './pipeline/filters'
import { applyReplacements, tidyWhitespace } from './pipeline/replace'
import { publishPost } from './publish/telegram'
import { describeError } from './sources/http'
import { fetchForSource } from './sources/index'

export interface PollOutcome {
  fetched: number
  published: number
  skipped: number
  error: string | null
}

/** Telegram allows about 20 messages a minute per channel; keep a small gap. */
const SEND_GAP_MS = 250

/** Keeps the database from growing forever on a busy feed. */
const RETENTION_DAYS = 90

/**
 * The free plan allows a limited number of subrequests per invocation, so one
 * cron tick only touches a handful of sources. The next tick picks up the rest.
 */
const MAX_SOURCES_PER_TICK = 8

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export class Poller {
  constructor(
    private readonly api: Api,
    private readonly cfg: Config,
    private readonly db: D1Database,
  ) {}

  /** Called by the cron trigger: polls every source whose interval has elapsed. */
  async pollDue(): Promise<{ polled: number; published: number }> {
    const sources = await all<SourceRow>(
      this.db,
      "SELECT * FROM sources WHERE enabled = 1 ORDER BY COALESCE(last_polled_at, '') ASC",
    )

    const now = Date.now()
    let polled = 0
    let published = 0

    for (const source of sources) {
      if (polled >= MAX_SOURCES_PER_TICK) break

      if (source.last_polled_at) {
        const last = Date.parse(source.last_polled_at)
        if (!Number.isNaN(last) && now - last < source.interval_minutes * 60_000) continue
      }

      const outcome = await this.pollSource(source.id)
      polled += 1
      published += outcome.published
    }

    return { polled, published }
  }

  async prune(): Promise<number> {
    const cutoff = new Date(Date.now() - RETENTION_DAYS * 86_400_000).toISOString()
    return run(this.db, 'DELETE FROM posts WHERE fetched_at < ?', cutoff)
  }

  async pollSource(sourceId: number): Promise<PollOutcome> {
    const source = await first<SourceRow>(this.db, 'SELECT * FROM sources WHERE id = ?', sourceId)
    if (!source) return { fetched: 0, published: 0, skipped: 0, error: 'источник не найден' }

    let posts: RawPost[]
    try {
      posts = await fetchForSource(source, { cfg: this.cfg })
    } catch (error) {
      const message = describeError(error)
      await this.markPolled(source.id, message, source.cursor)
      return { fetched: 0, published: 0, skipped: 0, error: message }
    }

    const priming = source.cursor === null
    const routes = await all<RouteRow>(
      this.db,
      'SELECT * FROM routes WHERE source_id = ? AND enabled = 1',
      source.id,
    )

    let published = 0
    let skipped = 0
    let newest = source.cursor

    const sorted = [...posts].sort((a, b) =>
      (a.publishedAt ?? '').localeCompare(b.publishedAt ?? ''),
    )

    for (const post of sorted) {
      if (post.publishedAt && (!newest || post.publishedAt > newest)) {
        newest = post.publishedAt
      }

      const postId = await this.storePost(source.id, post)
      if (postId === null) continue

      if (priming) {
        for (const route of routes) {
          await this.recordDelivery(postId, route.id, 'skipped', 'первый запуск источника', null)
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
          await this.recordDelivery(postId, route.id, 'skipped', reason, null)
          skipped += 1
          continue
        }

        const chatId = await this.chatId(route.channel_id)
        if (!chatId) {
          await this.recordDelivery(postId, route.id, 'failed', 'канал удалён', null)
          skipped += 1
          continue
        }

        try {
          const messageId = await publishPost(this.api, chatId, prepared)
          await this.recordDelivery(postId, route.id, 'sent', null, messageId)
          published += 1
        } catch (error) {
          await this.recordDelivery(postId, route.id, 'failed', describeError(error), null)
        }

        await sleep(SEND_GAP_MS)
      }
    }

    await this.markPolled(source.id, null, newest ?? new Date().toISOString())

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
  private async storePost(sourceId: number, post: RawPost): Promise<number | null> {
    const changes = await run(
      this.db,
      `INSERT OR IGNORE INTO posts (source_id, external_id, url, title, text, media, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      sourceId,
      post.externalId,
      post.url ?? null,
      post.title ?? null,
      post.text ?? null,
      JSON.stringify(post.media),
      post.publishedAt ?? null,
    )

    if (changes === 0) return null

    const row = await first<{ id: number }>(
      this.db,
      'SELECT id FROM posts WHERE source_id = ? AND external_id = ?',
      sourceId,
      post.externalId,
    )

    return row?.id ?? null
  }

  private async chatId(channelId: number): Promise<string | null> {
    const channel = await first<ChannelRow>(this.db, 'SELECT * FROM channels WHERE id = ?', channelId)
    return channel?.chat_id ?? null
  }

  private async recordDelivery(
    postId: number,
    routeId: number,
    status: 'sent' | 'skipped' | 'failed',
    reason: string | null,
    messageId: number | null,
  ): Promise<void> {
    await run(
      this.db,
      'INSERT INTO deliveries (post_id, route_id, status, reason, message_id) VALUES (?, ?, ?, ?, ?)',
      postId,
      routeId,
      status,
      reason,
      messageId,
    )
  }

  private async markPolled(sourceId: number, error: string | null, cursor: string | null): Promise<void> {
    await run(
      this.db,
      'UPDATE sources SET last_polled_at = ?, last_error = ?, cursor = ? WHERE id = ?',
      new Date().toISOString(),
      error,
      cursor,
      sourceId,
    )
  }
}

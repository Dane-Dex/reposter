import Fastify, { type FastifyInstance } from 'fastify'
import type { Api } from 'grammy'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { config } from '../config.js'
import { openDb, type DB } from '../db/index.js'
import type { Poller } from '../scheduler/poller.js'
import { registerApi } from './routes.js'

const ADMIN_ID = 111

const apiStub = {
  getChat: async (chatId: string | number) => ({ id: Number(chatId), title: 'Тестовый канал', username: 'testchan' }),
} as unknown as Api

const pollerStub = {
  pollSource: async () => ({ fetched: 0, published: 0, skipped: 0, error: null }),
} as unknown as Poller

let db: DB
let app: FastifyInstance
let previousDevUserId: number

beforeEach(async () => {
  db = openDb(':memory:')
  app = Fastify()
  await registerApi(app, { db, api: apiStub, poller: pollerStub })
  previousDevUserId = config.devUserId
  config.devUserId = ADMIN_ID
})

afterEach(async () => {
  config.devUserId = previousDevUserId
  await app.close()
  db.close()
})

describe('API', () => {
  it('отдаёт health без авторизации', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/health' })
    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ ok: true })
  })

  it('закрывает API без initData, когда dev-режим выключен', async () => {
    config.devUserId = 0
    const response = await app.inject({ method: 'GET', url: '/api/state' })
    expect(response.statusCode).toBe(401)
  })

  it('отдаёт состояние с пустыми коллекциями', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/state' })
    expect(response.statusCode).toBe(200)

    const body = response.json() as {
      me: { id: number }
      channels: unknown[]
      sources: unknown[]
      stats: { sources: number }
    }

    expect(body.me.id).toBe(ADMIN_ID)
    expect(body.channels).toEqual([])
    expect(body.sources).toEqual([])
    expect(body.stats.sources).toBe(0)
  })

  it('добавляет канал и не даёт добавить его дважды', async () => {
    const first = await app.inject({
      method: 'POST',
      url: '/api/channels',
      payload: { chatId: '-100123' },
    })
    expect(first.statusCode).toBe(200)
    expect(first.json()).toMatchObject({ chatId: '-100123', title: 'Тестовый канал' })

    const second = await app.inject({
      method: 'POST',
      url: '/api/channels',
      payload: { chatId: '-100123' },
    })
    expect(second.statusCode).toBe(400)
  })

  it('создаёт связку источника с каналом и обновляет фильтры', async () => {
    const channel = await app.inject({
      method: 'POST',
      url: '/api/channels',
      payload: { chatId: '-100500' },
    })
    const channelId = (channel.json() as { id: number }).id

    const insert = db
      .prepare(
        "INSERT INTO sources (kind, url, external_id, title) VALUES ('rss', 'https://x/feed', 'https://x/feed', 'X')",
      )
      .run()
    const sourceId = Number(insert.lastInsertRowid)

    const route = await app.inject({
      method: 'POST',
      url: '/api/routes',
      payload: { sourceId, channelId },
    })
    expect(route.statusCode).toBe(200)

    const routeId = (route.json() as { id: number }).id

    const patched = await app.inject({
      method: 'PATCH',
      url: `/api/routes/${routeId}`,
      payload: {
        filters: { stopWords: ['реклама'], requireWords: [], minTextLength: 10, maxTextLength: 100, onlyWithMedia: true },
        replacements: [{ from: 'промокод', to: '' }],
      },
    })

    expect(patched.statusCode).toBe(200)
    expect(patched.json()).toMatchObject({
      enabled: true,
      filters: { stopWords: ['реклама'], minTextLength: 10, onlyWithMedia: true },
      replacements: [{ from: 'промокод', to: '', regex: false }],
    })

    const duplicate = await app.inject({
      method: 'POST',
      url: '/api/routes',
      payload: { sourceId, channelId },
    })
    expect(duplicate.statusCode).toBe(400)
  })

  it('удаляет источник вместе со связками', async () => {
    db.prepare(
      "INSERT INTO sources (kind, url, external_id) VALUES ('rss', 'https://y/feed', 'https://y/feed')",
    ).run()
    const source = db.prepare('SELECT id FROM sources').get() as { id: number }

    const response = await app.inject({ method: 'DELETE', url: `/api/sources/${source.id}` })
    expect(response.statusCode).toBe(204)

    const routes = db.prepare('SELECT COUNT(*) AS n FROM routes').get() as { n: number }
    expect(routes.n).toBe(0)
  })
})

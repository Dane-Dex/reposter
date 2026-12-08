import Fastify, { type FastifyInstance } from 'fastify'
import { webhookCallback, type Api, type Bot } from 'grammy'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'

import { config } from '../config.js'
import type { DB } from '../db/index.js'
import type { Poller } from '../scheduler/poller.js'
import { registerApi } from './routes.js'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

export interface ServerDeps {
  db: DB
  api: Api
  poller: Poller
  bot: Bot
}

export async function createServer(deps: ServerDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: false, bodyLimit: 1_000_000 })

  await registerApi(app, { db: deps.db, api: deps.api, poller: deps.poller })

  if (config.webhookUrl) {
    const handler = webhookCallback(deps.bot, 'fastify', { secretToken: config.webhookSecret })
    app.post(`/tg/${config.webhookSecret}`, handler)
    app.post('/tg', handler)
  }

  const publicDir = resolve(process.cwd(), 'public')

  app.get('/*', async (request, reply) => {
    const rawPath = request.url.split('?')[0] ?? '/'
    const decoded = decodeURIComponent(rawPath === '/' ? '/index.html' : rawPath)

    // Unknown API routes must not fall through to the Mini App shell.
    if (rawPath.startsWith('/api/')) {
      return reply.code(404).send({ error: 'Не найдено' })
    }

    const candidate = resolve(join(publicDir, decoded))

    if (candidate !== publicDir && !candidate.startsWith(publicDir + sep)) {
      return reply.code(403).send({ error: 'forbidden' })
    }

    if (candidate !== publicDir && existsSync(candidate)) {
      const ext = extname(candidate)
      if (ext) {
        return reply.type(MIME[ext] ?? 'application/octet-stream').send(await readFile(candidate))
      }
    }

    const index = join(publicDir, 'index.html')
    if (existsSync(index)) {
      return reply.type(MIME['.html'] ?? 'text/html').send(await readFile(index))
    }

    return reply.code(404).send({ error: 'Mini App не собран. Выполните npm run build:web' })
  })

  return app
}

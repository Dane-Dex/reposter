import { Api, webhookCallback, type Bot } from 'grammy'

import { createBot } from './bot/index'
import { configFrom, type Config, type Env } from './env'
import { Poller } from './poller'
import { describeError } from './sources/http'

interface Runtime {
  token: string
  cfg: Config
  bot: Bot
  poller: Poller
  handler: (request: Request) => Promise<Response>
}

/**
 * A Worker isolate is reused across requests, so the bot is built once.
 * Rebuilding it per request would call getMe on every update.
 */
let cached: Runtime | null = null

function runtime(env: Env): Runtime {
  const cfg = configFrom(env)
  if (cached && cached.token === cfg.botToken) return cached

  const api = new Api(cfg.botToken)
  const poller = new Poller(api, cfg, env.DB)
  const bot = createBot(cfg, env.DB, poller)

  const handler = cfg.webhookSecret
    ? webhookCallback(bot, 'cloudflare-mod', { secretToken: cfg.webhookSecret })
    : webhookCallback(bot, 'cloudflare-mod')

  cached = { token: cfg.botToken, cfg, bot, poller, handler }
  return cached
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/tg') {
      return runtime(env).handler(request)
    }

    // Telegram is often unreachable from a developer machine, but this Worker
    // sits next to it. Called once after deploy to register the webhook.
    if (url.pathname === '/setup') {
      const cfg = configFrom(env)
      if (!cfg.webhookSecret || url.searchParams.get('key') !== cfg.webhookSecret) {
        return new Response('forbidden', { status: 403 })
      }
      if (!cfg.botToken) {
        return new Response('BOT_TOKEN is not set', { status: 500 })
      }

      const api = new Api(cfg.botToken)
      const target = `${url.origin}/tg`

      try {
        await api.setWebhook(target, {
          secret_token: cfg.webhookSecret,
          drop_pending_updates: true,
        })
        const me = await api.getMe()
        const info = await api.getWebhookInfo()

        return Response.json({
          ok: true,
          bot: me.username,
          webhook: info.url,
          pending: info.pending_update_count,
        })
      } catch (error) {
        return Response.json({ ok: false, error: describeError(error) }, { status: 500 })
      }
    }

    // Manual tick, for testing and as a fallback if Cron Triggers are unavailable
    // on the current plan: any external scheduler can call this URL.
    if (url.pathname === '/tick') {
      const cfg = configFrom(env)
      if (!cfg.webhookSecret || url.searchParams.get('key') !== cfg.webhookSecret) {
        return new Response('forbidden', { status: 403 })
      }

      const { poller } = runtime(env)
      const result = await poller.pollDue()
      return Response.json({ ok: true, ...result })
    }

    if (url.pathname === '/' || url.pathname === '/health') {
      return new Response('reposter: ok', {
        status: 200,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      })
    }

    return new Response('not found', { status: 404 })
  },

  async scheduled(
    controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    const { poller } = runtime(env)

    // Housekeeping once a day is enough and keeps writes down.
    const at = new Date(controller.scheduledTime)
    if (at.getUTCHours() === 3) {
      ctx.waitUntil(poller.prune().then((removed) => console.log(`pruned ${removed} posts`)))
    }

    ctx.waitUntil(
      poller.pollDue().then((result) => {
        console.log(`cron: опрошено ${result.polled}, отправлено ${result.published}`)
      }),
    )
  },
} satisfies ExportedHandler<Env>

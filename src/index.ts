import { Api } from 'grammy'

import { createServer } from './api/server.js'
import { createBot } from './bot/index.js'
import { assertConfig, config } from './config.js'
import { getDb } from './db/index.js'
import { log } from './lib/logger.js'
import { Poller } from './scheduler/poller.js'

async function main(): Promise<void> {
  assertConfig()

  const db = getDb()
  const api = new Api(config.botToken)
  const poller = new Poller(api, db)
  const bot = createBot(db, poller)
  const app = await createServer({ db, api, poller, bot })

  poller.prune()

  if (config.webhookUrl) {
    const url = `${config.webhookUrl}/tg/${config.webhookSecret}`
    await bot.api.setWebhook(url, {
      secret_token: config.webhookSecret,
      drop_pending_updates: false,
    })
    log.info(`вебхук установлен: ${url}`)
  } else {
    void bot.start({
      onStart: (me) => log.info(`бот @${me.username} запущен через long polling`),
    })
  }

  await app.listen({ port: config.port, host: '0.0.0.0' })
  log.info(`HTTP слушает :${config.port}${config.publicUrl ? `, панель ${config.publicUrl}` : ''}`)

  poller.start()

  const shutdown = async (signal: string): Promise<void> => {
    log.info(`получен ${signal}, останавливаюсь`)
    poller.stop()
    await bot.stop().catch(() => undefined)
    await app.close().catch(() => undefined)
    db.close()
    process.exit(0)
  }

  process.once('SIGINT', () => void shutdown('SIGINT'))
  process.once('SIGTERM', () => void shutdown('SIGTERM'))
}

main().catch((error) => {
  log.error('не удалось запуститься', error)
  process.exit(1)
})

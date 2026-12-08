import { Api } from 'grammy'

import { assertConfig, config } from '../config.js'
import { getDb } from '../db/index.js'
import { log } from '../lib/logger.js'
import type { SourceRow } from '../model/types.js'
import { Poller } from '../scheduler/poller.js'

/**
 * One-shot poll. Useful when the process is started by an external scheduler
 * (systemd timer, cron, GitHub Actions) instead of running as a daemon.
 */
async function main(): Promise<void> {
  assertConfig()

  const db = getDb()
  const api = new Api(config.botToken)
  const poller = new Poller(api, db)

  poller.prune()

  const rows = db.prepare('SELECT * FROM sources WHERE enabled = 1').all() as SourceRow[]

  let published = 0
  let failed = 0

  for (const row of rows) {
    const outcome = await poller.pollSource(row.id)
    published += outcome.published
    if (outcome.error) failed += 1
  }

  log.info(
    `опрос завершён: источников ${rows.length}, отправлено ${published}, с ошибкой ${failed}`,
  )

  db.close()
}

main().catch((error) => {
  log.error('опрос упал', error)
  process.exit(1)
})

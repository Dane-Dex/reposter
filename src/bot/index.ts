import { Bot, InlineKeyboard } from 'grammy'

import { config, isAdmin } from '../config.js'
import type { DB } from '../db/index.js'
import { log } from '../lib/logger.js'
import type { SourceRow } from '../model/types.js'
import type { Poller } from '../scheduler/poller.js'
import { describeError } from '../sources/http.js'
import { detectAdapter } from '../sources/index.js'

const HELP = [
  'Панель управления — кнопка ниже.',
  '',
  'Команды:',
  '/add <ссылка> — добавить источник',
  '/list — список источников',
  '/poll — проверить всё сейчас',
  '/id — узнать id чата',
].join('\n')

export function createBot(db: DB, poller: Poller): Bot {
  const bot = new Bot(config.botToken)

  bot.use(async (ctx, next) => {
    if (ctx.chat?.type === 'channel') {
      const text = ctx.channelPost?.text?.trim() ?? ''
      if (text.startsWith('/id')) {
        await ctx.reply(`chat_id: ${ctx.chat.id}`)
      }
      return
    }

    const userId = ctx.from?.id
    if (!userId || !isAdmin(userId)) {
      if (ctx.chat?.type === 'private') {
        await ctx.reply('Бот приватный: доступ есть только у администратора из ADMIN_IDS.')
      }
      return
    }

    await next()
  })

  bot.command('start', async (ctx) => {
    const keyboard = new InlineKeyboard()
    if (config.publicUrl) {
      keyboard.webApp('Открыть панель', `${config.publicUrl}/`)
    }
    await ctx.reply(config.publicUrl ? HELP : `${HELP}\n\nPUBLIC_URL не задан, кнопка панели недоступна.`, {
      reply_markup: config.publicUrl ? keyboard : undefined,
    })
  })

  bot.command('help', async (ctx) => {
    await ctx.reply(HELP)
  })

  bot.command('id', async (ctx) => {
    await ctx.reply(`chat_id: ${ctx.chat.id}\nyour_id: ${ctx.from?.id ?? 'unknown'}`)
  })

  bot.command('add', async (ctx) => {
    const url = ctx.match.trim()
    if (!url) {
      await ctx.reply('Пришлите ссылку, например:\n/add https://vk.com/somegroup')
      return
    }

    const adapter = detectAdapter(url)

    try {
      const parsed = await adapter.parse(url)
      const exists = db
        .prepare('SELECT id FROM sources WHERE kind = ? AND external_id = ?')
        .get(parsed.kind, parsed.externalId)

      if (exists) {
        await ctx.reply('Такой источник уже добавлен.')
        return
      }

      const result = db
        .prepare(
          `INSERT INTO sources (kind, url, external_id, title, interval_minutes)
           VALUES (?, ?, ?, ?, 15)`,
        )
        .run(parsed.kind, parsed.url, parsed.externalId, parsed.title ?? null)

      log.info(`бот добавил источник ${result.lastInsertRowid}: ${parsed.kind} ${parsed.externalId}`)
      await ctx.reply(
        `Добавил: ${parsed.title ?? parsed.url}\nТип: ${parsed.kind}\nИнтервал: 15 минут.\n\nНастройте канал в панели.`,
      )
    } catch (error) {
      await ctx.reply(`Не получилось: ${describeError(error)}`)
    }
  })

  bot.command('list', async (ctx) => {
    const rows = db.prepare('SELECT * FROM sources ORDER BY id').all() as SourceRow[]
    if (rows.length === 0) {
      await ctx.reply('Источников пока нет. Добавьте: /add <ссылка>')
      return
    }

    const lines = rows.map((row) => {
      const state = row.enabled === 1 ? 'вкл' : 'выкл'
      const error = row.last_error ? `\n   ошибка: ${row.last_error}` : ''
      return `${row.id}. [${row.kind}/${state}] ${row.title ?? row.url}${error}`
    })

    await ctx.reply(lines.join('\n'))
  })

  bot.command('poll', async (ctx) => {
    const rows = db.prepare('SELECT * FROM sources WHERE enabled = 1').all() as SourceRow[]
    if (rows.length === 0) {
      await ctx.reply('Нет включённых источников.')
      return
    }

    await ctx.reply(`Проверяю ${rows.length} источник(ов), подождите...`)

    let published = 0
    let errors = 0
    for (const row of rows) {
      const outcome = await poller.pollSource(row.id)
      published += outcome.published
      if (outcome.error) errors += 1
    }

    await ctx.reply(`Готово. Новых постов: ${published}. Источников с ошибкой: ${errors}.`)
  })

  bot.catch((error) => {
    log.error('ошибка бота', error.error)
  })

  return bot
}

import type { Bot } from 'grammy'
import type { DB } from '../db/index.js'
import { log } from '../lib/logger.js'
import {
  parseFilters,
  parseReplacements,
  type ChannelRow,
  type RouteRow,
  type SourceRow,
} from '../model/types.js'
import type { Poller } from '../scheduler/poller.js'
import { describeError } from '../sources/http.js'
import { detectAdapter } from '../sources/index.js'
import { formatRouteDetail, formatRouteList, formatSourceList, formatStatus } from './format.js'
import { chunk, parseId, parsePair, parseWords, safe, splitArg } from './util.js'

/** grammy types `ctx.match` as a string, a match array, or undefined. */
function arg(match: string | RegExpMatchArray | undefined): string {
  if (typeof match === 'string') return match.trim()
  if (Array.isArray(match)) return (match[0] ?? '').trim()
  return ''
}

function loadSource(db: DB, id: number): SourceRow | undefined {  return db.prepare('SELECT * FROM sources WHERE id = ?').get(id) as SourceRow | undefined
}

function loadChannel(db: DB, id: number): ChannelRow | undefined {
  return db.prepare('SELECT * FROM channels WHERE id = ?').get(id) as ChannelRow | undefined
}

function loadRoute(db: DB, id: number): RouteRow | undefined {
  return db.prepare('SELECT * FROM routes WHERE id = ?').get(id) as RouteRow | undefined
}

function allSources(db: DB): SourceRow[] {
  return db.prepare('SELECT * FROM sources ORDER BY id').all() as SourceRow[]
}

function allChannels(db: DB): ChannelRow[] {
  return db.prepare('SELECT * FROM channels ORDER BY id').all() as ChannelRow[]
}

function allRoutes(db: DB): RouteRow[] {
  return db.prepare('SELECT * FROM routes ORDER BY id').all() as RouteRow[]
}

/** Sends a possibly long text, splitting it into Telegram-sized messages. */
async function sendLong(ctx: { reply: (text: string) => Promise<unknown> }, text: string): Promise<void> {
  for (const part of chunk(text)) {
    await ctx.reply(part)
  }
}

export function registerCommands(bot: Bot, db: DB, poller: Poller): void {
  // ---------- каналы ----------

  bot.command(
    'channels',
    safe(async (ctx) => {
      const channels = allChannels(db)
      if (channels.length === 0) {
        await ctx.reply(
          'Каналов нет.\n\nДобавьте меня админом в канал, отправьте там /id, затем:\n/channel_add <chat_id>',
        )
        return
      }

      const lines = channels.map((channel) => {
        const target = channel.username ? `@${channel.username}` : channel.chat_id
        return `${channel.id}. ${channel.title ?? 'без названия'} (${target})`
      })

      await ctx.reply(lines.join('\n'))
    }),
  )

  bot.command(
    'channel_add',
    safe(async (ctx) => {
      const target = arg(ctx.match)
      if (!target) {
        await ctx.reply('Укажите канал: /channel_add -1001234567890 или /channel_add @my_channel')
        return
      }

      const exists = db.prepare('SELECT id FROM channels WHERE chat_id = ?').get(target)
      if (exists) {
        await ctx.reply('Этот канал уже добавлен.')
        return
      }

      try {
        const chat = await ctx.api.getChat(target)
        const title = 'title' in chat ? (chat.title ?? null) : null
        const username = 'username' in chat ? (chat.username ?? null) : null

        const result = db
          .prepare('INSERT INTO channels (chat_id, title, username) VALUES (?, ?, ?)')
          .run(String(chat.id), title, username)

        await ctx.reply(
          `Канал #${result.lastInsertRowid} добавлен: ${title ?? chat.id}\nТеперь привяжите к нему источник: /link <id источника> ${result.lastInsertRowid}`,
        )
      } catch (error) {
        await ctx.reply(
          `Не получилось: ${describeError(error)}.\nПроверьте, что я администратор канала с правом публикации.`,
        )
      }
    }),
  )

  bot.command(
    'channel_del',
    safe(async (ctx) => {
      const id = parseId(arg(ctx.match))
      if (!id) {
        await ctx.reply('Укажите id канала: /channel_del 1. Список: /channels')
        return
      }

      const result = db.prepare('DELETE FROM channels WHERE id = ?').run(id)
      if (result.changes === 0) {
        await ctx.reply('Такого канала нет. Список: /channels')
        return
      }

      await ctx.reply(`Канал #${id} удалён вместе со связками.`)
    }),
  )

  // ---------- источники ----------

  bot.command(
    'add',
    safe(async (ctx) => {
      const url = arg(ctx.match)
      if (!url) {
        await ctx.reply('Пришлите ссылку: /add https://vk.com/somegroup')
        return
      }

      const adapter = detectAdapter(url)
      const parsed = await adapter.parse(url)

      const exists = db
        .prepare('SELECT id FROM sources WHERE kind = ? AND external_id = ?')
        .get(parsed.kind, parsed.externalId)
      if (exists) {
        await ctx.reply('Такой источник уже добавлен. Список: /list')
        return
      }

      const result = db
        .prepare(
          `INSERT INTO sources (kind, url, external_id, title, interval_minutes)
           VALUES (?, ?, ?, ?, 15)`,
        )
        .run(parsed.kind, parsed.url, parsed.externalId, parsed.title ?? null)

      const id = Number(result.lastInsertRowid)
      log.info(`бот добавил источник ${id}: ${parsed.kind} ${parsed.externalId}`)

      await ctx.reply(
        [
          `Источник #${id} добавлен: ${parsed.title ?? parsed.url}`,
          `Тип: ${parsed.kind}, интервал 15 минут.`,
          '',
          `Привяжите канал: /link ${id} <id канала>`,
          'Без связки посты никуда не уходят.',
        ].join('\n'),
      )
    }),
  )

  bot.command(
    'list',
    safe(async (ctx) => {
      const sources = allSources(db)
      const routes = allRoutes(db)
      const channels = new Map(allChannels(db).map((channel) => [channel.id, channel]))
      const bySource = new Map<number, RouteRow[]>()
      for (const route of routes) {
        const list = bySource.get(route.source_id) ?? []
        list.push(route)
        bySource.set(route.source_id, list)
      }

      await sendLong(ctx, formatSourceList(sources, bySource, channels))
    }),
  )

  bot.command(
    'del',
    safe(async (ctx) => {
      const id = parseId(arg(ctx.match))
      if (!id) {
        await ctx.reply('Укажите id источника: /del 2. Список: /list')
        return
      }

      const result = db.prepare('DELETE FROM sources WHERE id = ?').run(id)
      await ctx.reply(
        result.changes === 0 ? 'Такого источника нет. Список: /list' : `Источник #${id} удалён.`,
      )
    }),
  )

  bot.command(
    'on',
    safe(async (ctx) => {
      await setEnabled(ctx, db, arg(ctx.match), true)
    }),
  )

  bot.command(
    'off',
    safe(async (ctx) => {
      await setEnabled(ctx, db, arg(ctx.match), false)
    }),
  )

  bot.command(
    'every',
    safe(async (ctx) => {
      const { head, tail } = splitArg(arg(ctx.match))
      const id = parseId(head)
      const minutes = parseId(tail)

      if (!id || !minutes || minutes < 5 || minutes > 1440) {
        await ctx.reply('Формат: /every <id источника> <минуты от 5 до 1440>\nПример: /every 2 10')
        return
      }

      const result = db
        .prepare('UPDATE sources SET interval_minutes = ? WHERE id = ?')
        .run(minutes, id)

      await ctx.reply(
        result.changes === 0
          ? 'Такого источника нет. Список: /list'
          : `Источник #${id}: интервал ${minutes} мин.`,
      )
    }),
  )

  bot.command(
    'poll',
    safe(async (ctx) => {
      const id = parseId(arg(ctx.match))

      if (id) {
        if (!loadSource(db, id)) {
          await ctx.reply('Такого источника нет. Список: /list')
          return
        }
        await ctx.reply(`Опрашиваю источник #${id}...`)
        const outcome = await poller.pollSource(id)
        await ctx.reply(describeOutcome(outcome))
        return
      }

      const sources = allSources(db).filter((source) => source.enabled === 1)
      if (sources.length === 0) {
        await ctx.reply('Нет включённых источников.')
        return
      }

      await ctx.reply(`Проверяю ${sources.length} источник(ов), это может занять минуту...`)

      let published = 0
      let failed = 0
      for (const source of sources) {
        const outcome = await poller.pollSource(source.id)
        published += outcome.published
        if (outcome.error) failed += 1
      }

      await ctx.reply(`Готово. Отправлено постов: ${published}. Источников с ошибкой: ${failed}.`)
    }),
  )

  // ---------- связки ----------

  bot.command(
    'link',
    safe(async (ctx) => {
      const { head, tail } = splitArg(arg(ctx.match))
      const sourceId = parseId(head)
      const channelId = parseId(tail)

      if (!sourceId || !channelId) {
        await ctx.reply(
          'Формат: /link <id источника> <id канала>\nСписок источников: /list, каналов: /channels',
        )
        return
      }

      if (!loadSource(db, sourceId)) {
        await ctx.reply('Такого источника нет. Список: /list')
        return
      }
      if (!loadChannel(db, channelId)) {
        await ctx.reply('Такого канала нет. Список: /channels')
        return
      }

      const exists = db
        .prepare('SELECT id FROM routes WHERE source_id = ? AND channel_id = ?')
        .get(sourceId, channelId)
      if (exists) {
        await ctx.reply('Такая связка уже есть. Список: /routes')
        return
      }

      const result = db
        .prepare('INSERT INTO routes (source_id, channel_id) VALUES (?, ?)')
        .run(sourceId, channelId)

      await ctx.reply(
        [
          `Связка #${result.lastInsertRowid} создана.`,
          'Первая проверка источника ничего не опубликует: она запомнит, что уже есть, и дальше пойдут только новые посты.',
          `Настройки: /route ${result.lastInsertRowid}`,
        ].join('\n'),
      )
    }),
  )

  bot.command(
    'unlink',
    safe(async (ctx) => {
      const id = parseId(arg(ctx.match))
      if (!id) {
        await ctx.reply('Укажите id связки: /unlink 1. Список: /routes')
        return
      }

      const result = db.prepare('DELETE FROM routes WHERE id = ?').run(id)
      await ctx.reply(
        result.changes === 0 ? 'Такой связки нет. Список: /routes' : `Связка #${id} удалена.`,
      )
    }),
  )

  bot.command(
    'routes',
    safe(async (ctx) => {
      const sources = new Map(allSources(db).map((source) => [source.id, source]))
      const channels = new Map(allChannels(db).map((channel) => [channel.id, channel]))
      await sendLong(ctx, formatRouteList(allRoutes(db), sources, channels))
    }),
  )

  bot.command(
    'route',
    safe(async (ctx) => {
      const id = parseId(arg(ctx.match))
      if (!id) {
        await ctx.reply('Укажите id связки: /route 1. Список: /routes')
        return
      }

      const route = loadRoute(db, id)
      if (!route) {
        await ctx.reply('Такой связки нет. Список: /routes')
        return
      }

      await ctx.reply(
        formatRouteDetail(route, loadSource(db, route.source_id), loadChannel(db, route.channel_id)),
      )
    }),
  )

  bot.command(
    'stop',
    safe(async (ctx) => {
      await updateFilters(ctx, db, arg(ctx.match), (filters, words) => {
        filters.stopWords = words
      }, 'стоп-слова')
    }),
  )

  bot.command(
    'need',
    safe(async (ctx) => {
      await updateFilters(ctx, db, arg(ctx.match), (filters, words) => {
        filters.requireWords = words
      }, 'обязательные слова')
    }),
  )

  bot.command(
    'len',
    safe(async (ctx) => {
      const { head, tail } = splitArg(arg(ctx.match))
      const id = parseId(head)
      const bounds = tail.split(/\s+/).map((value) => Number(value))
      const min = bounds[0]
      const max = bounds[1]

      if (!id || !Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max < min) {
        await ctx.reply('Формат: /len <id связки> <минимум> <максимум>\nПример: /len 1 100 3000')
        return
      }

      const route = loadRoute(db, id)
      if (!route) {
        await ctx.reply('Такой связки нет. Список: /routes')
        return
      }

      const filters = parseFilters(route.filters)
      filters.minTextLength = min
      filters.maxTextLength = max
      db.prepare('UPDATE routes SET filters = ? WHERE id = ?').run(JSON.stringify(filters), id)

      await ctx.reply(`Связка #${id}: длина текста ${min}–${max}.`)
    }),
  )

  bot.command(
    'media',
    safe(async (ctx) => {
      const { head, tail } = splitArg(arg(ctx.match))
      const id = parseId(head)
      const mode = tail.toLowerCase()

      if (!id || (mode !== 'on' && mode !== 'off')) {
        await ctx.reply('Формат: /media <id связки> on|off')
        return
      }

      const route = loadRoute(db, id)
      if (!route) {
        await ctx.reply('Такой связки нет. Список: /routes')
        return
      }

      const filters = parseFilters(route.filters)
      filters.onlyWithMedia = mode === 'on'
      db.prepare('UPDATE routes SET filters = ? WHERE id = ?').run(JSON.stringify(filters), id)

      await ctx.reply(`Связка #${id}: только с медиа — ${mode === 'on' ? 'да' : 'нет'}.`)
    }),
  )

  bot.command(
    'replace',
    safe(async (ctx) => {
      await addReplacement(ctx, db, arg(ctx.match), false)
    }),
  )

  bot.command(
    'replace_re',
    safe(async (ctx) => {
      await addReplacement(ctx, db, arg(ctx.match), true)
    }),
  )

  bot.command(
    'replace_clear',
    safe(async (ctx) => {
      const id = parseId(arg(ctx.match))
      if (!id) {
        await ctx.reply('Укажите id связки: /replace_clear 1')
        return
      }

      const route = loadRoute(db, id)
      if (!route) {
        await ctx.reply('Такой связки нет. Список: /routes')
        return
      }

      db.prepare("UPDATE routes SET replacements = '[]' WHERE id = ?").run(id)
      await ctx.reply(`Связка #${id}: замены очищены.`)
    }),
  )

  // ---------- прочее ----------

  bot.command(
    'status',
    safe(async (ctx) => {
      const count = (sql: string, ...params: unknown[]): number => {
        const row = db.prepare(sql).get(...params) as { n: number } | undefined
        return row?.n ?? 0
      }
      const since = new Date(Date.now() - 86_400_000).toISOString()

      await ctx.reply(
        formatStatus({
          sources: count('SELECT COUNT(*) AS n FROM sources'),
          enabled: count('SELECT COUNT(*) AS n FROM sources WHERE enabled = 1'),
          channels: count('SELECT COUNT(*) AS n FROM channels'),
          routes: count('SELECT COUNT(*) AS n FROM routes'),
          posts: count('SELECT COUNT(*) AS n FROM posts'),
          sent: count("SELECT COUNT(*) AS n FROM deliveries WHERE status = 'sent'"),
          failed: count("SELECT COUNT(*) AS n FROM deliveries WHERE status = 'failed'"),
          sentLast24h: count(
            "SELECT COUNT(*) AS n FROM deliveries WHERE status = 'sent' AND created_at > ?",
            since,
          ),
        }),
      )
    }),
  )
}

async function setEnabled(
  ctx: { reply: (text: string) => Promise<unknown> },
  db: DB,
  raw: string,
  enabled: boolean,
): Promise<void> {
  const ids = parseWords(raw)
    .map((value) => parseId(value))
    .filter((id): id is number => id !== null)

  if (ids.length === 0) {
    await ctx.reply(`Укажите id: /${enabled ? 'on' : 'off'} 1,2`)
    return
  }

  const statement = db.prepare('UPDATE sources SET enabled = ? WHERE id = ?')
  let changed = 0
  for (const id of ids) {
    changed += statement.run(enabled ? 1 : 0, id).changes
  }

  await ctx.reply(
    changed === 0
      ? 'Таких источников нет. Список: /list'
      : `Переключено источников: ${changed} → ${enabled ? 'включены' : 'выключены'}.`,
  )
}

async function updateFilters(
  ctx: { reply: (text: string) => Promise<unknown> },
  db: DB,
  raw: string,
  apply: (filters: ReturnType<typeof parseFilters>, words: string[]) => void,
  label: string,
): Promise<void> {
  const { head, tail } = splitArg(raw)
  const id = parseId(head)

  if (!id) {
    await ctx.reply(`Формат: /${label === 'стоп-слова' ? 'stop' : 'need'} <id связки> <слова через запятую>`)
    return
  }

  const route = loadRoute(db, id)
  if (!route) {
    await ctx.reply('Такой связки нет. Список: /routes')
    return
  }

  const words = parseWords(tail)
  const filters = parseFilters(route.filters)
  apply(filters, words)
  db.prepare('UPDATE routes SET filters = ? WHERE id = ?').run(JSON.stringify(filters), id)

  await ctx.reply(
    words.length === 0
      ? `Связка #${id}: ${label} очищены.`
      : `Связка #${id}: ${label} — ${words.join(', ')}.`,
  )
}

async function addReplacement(
  ctx: { reply: (text: string) => Promise<unknown> },
  db: DB,
  raw: string,
  regex: boolean,
): Promise<void> {
  const { head, tail } = splitArg(raw)
  const id = parseId(head)
  const pair = parsePair(tail)

  if (!id || !pair) {
    await ctx.reply(
      `Формат: /${regex ? 'replace_re' : 'replace'} <id связки> <что> => <на что>\nПример: /replace 1 промокод =>`,
    )
    return
  }

  if (regex) {
    try {
      new RegExp(pair.from)
    } catch {
      await ctx.reply('Это не похоже на корректную регулярку.')
      return
    }
  }

  const route = loadRoute(db, id)
  if (!route) {
    await ctx.reply('Такой связки нет. Список: /routes')
    return
  }

  const replacements = parseReplacements(route.replacements)
  replacements.push({ from: pair.from, to: pair.to, regex })
  db.prepare('UPDATE routes SET replacements = ? WHERE id = ?').run(
    JSON.stringify(replacements),
    id,
  )

  await ctx.reply(`Связка #${id}: замен добавлено ${replacements.length}. Показать: /route ${id}`)
}

function describeOutcome(outcome: {
  fetched: number
  published: number
  skipped: number
  error: string | null
}): string {
  if (outcome.error) return `Ошибка: ${outcome.error}`
  return `Получено ${outcome.fetched}, отправлено ${outcome.published}, пропущено ${outcome.skipped}.`
}

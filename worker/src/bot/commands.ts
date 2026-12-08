import type { Bot } from 'grammy'

import { all, first, run } from '../db'
import type { Config } from '../env'
import {
  parseFilters,
  parseReplacements,
  type ChannelRow,
  type RouteRow,
  type SourceRow,
} from '../model/types'
import type { Poller } from '../poller'
import { describeError } from '../sources/http'
import { detectAdapter } from '../sources/index'
import { formatRouteDetail, formatRouteList, formatSourceList, formatStatus } from './format'
import { chunk, parseId, parsePair, parseWords, safe, splitArg } from './util'

/** grammy types `ctx.match` as a string, a match array, or undefined. */
function arg(match: string | RegExpMatchArray | undefined): string {
  if (typeof match === 'string') return match.trim()
  if (Array.isArray(match)) return (match[0] ?? '').trim()
  return ''
}

function loadSource(db: D1Database, id: number): Promise<SourceRow | null> {
  return first<SourceRow>(db, 'SELECT * FROM sources WHERE id = ?', id)
}

function loadChannel(db: D1Database, id: number): Promise<ChannelRow | null> {
  return first<ChannelRow>(db, 'SELECT * FROM channels WHERE id = ?', id)
}

function loadRoute(db: D1Database, id: number): Promise<RouteRow | null> {
  return first<RouteRow>(db, 'SELECT * FROM routes WHERE id = ?', id)
}

function allSources(db: D1Database): Promise<SourceRow[]> {
  return all<SourceRow>(db, 'SELECT * FROM sources ORDER BY id')
}

function allChannels(db: D1Database): Promise<ChannelRow[]> {
  return all<ChannelRow>(db, 'SELECT * FROM channels ORDER BY id')
}

function allRoutes(db: D1Database): Promise<RouteRow[]> {
  return all<RouteRow>(db, 'SELECT * FROM routes ORDER BY id')
}

async function sendLong(
  ctx: { reply: (text: string) => Promise<unknown> },
  text: string,
): Promise<void> {
  for (const part of chunk(text)) {
    await ctx.reply(part)
  }
}

export function registerCommands(bot: Bot, cfg: Config, db: D1Database, poller: Poller): void {
  // ---------- каналы ----------

  bot.command(
    'channels',
    safe(async (ctx) => {
      const channels = await allChannels(db)
      if (channels.length === 0) {
        await ctx.reply(
          'Каналов нет.\n\nДобавьте меня админом в канал, отправьте там /id, затем:\n/channel_add <chat_id>',
        )
        return
      }

      await ctx.reply(
        channels
          .map((channel) => {
            const target = channel.username ? `@${channel.username}` : channel.chat_id
            return `${channel.id}. ${channel.title ?? 'без названия'} (${target})`
          })
          .join('\n'),
      )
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

      const exists = await first<{ id: number }>(db, 'SELECT id FROM channels WHERE chat_id = ?', target)
      if (exists) {
        await ctx.reply('Этот канал уже добавлен.')
        return
      }

      try {
        const chat = await ctx.api.getChat(target)
        const title = 'title' in chat ? (chat.title ?? null) : null
        const username = 'username' in chat ? (chat.username ?? null) : null

        await run(
          db,
          'INSERT INTO channels (chat_id, title, username) VALUES (?, ?, ?)',
          String(chat.id),
          title,
          username,
        )

        const row = await first<{ id: number }>(db, 'SELECT id FROM channels WHERE chat_id = ?', String(chat.id))

        await ctx.reply(
          `Канал #${row?.id ?? '?'} добавлен: ${title ?? chat.id}\nТеперь привяжите к нему источник: /link <id источника> ${row?.id ?? '?'}`,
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

      const changed = await run(db, 'DELETE FROM channels WHERE id = ?', id)
      await ctx.reply(changed === 0 ? 'Такого канала нет. Список: /channels' : `Канал #${id} удалён.`)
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
      const parsed = await adapter.parse(url, { cfg })

      const exists = await first<{ id: number }>(
        db,
        'SELECT id FROM sources WHERE kind = ? AND external_id = ?',
        parsed.kind,
        parsed.externalId,
      )
      if (exists) {
        await ctx.reply('Такой источник уже добавлен. Список: /list')
        return
      }

      await run(
        db,
        `INSERT INTO sources (kind, url, external_id, title, interval_minutes)
         VALUES (?, ?, ?, ?, 15)`,
        parsed.kind,
        parsed.url,
        parsed.externalId,
        parsed.title ?? null,
      )

      const row = await first<{ id: number }>(
        db,
        'SELECT id FROM sources WHERE kind = ? AND external_id = ?',
        parsed.kind,
        parsed.externalId,
      )
      const id = row?.id ?? 0
      console.log(`бот добавил источник ${id}: ${parsed.kind} ${parsed.externalId}`)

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
      const sources = await allSources(db)
      const routes = await allRoutes(db)
      const channels = new Map((await allChannels(db)).map((channel) => [channel.id, channel]))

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

      const changed = await run(db, 'DELETE FROM sources WHERE id = ?', id)
      await ctx.reply(changed === 0 ? 'Такого источника нет. Список: /list' : `Источник #${id} удалён.`)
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

      const changed = await run(db, 'UPDATE sources SET interval_minutes = ? WHERE id = ?', minutes, id)
      await ctx.reply(
        changed === 0 ? 'Такого источника нет. Список: /list' : `Источник #${id}: интервал ${minutes} мин.`,
      )
    }),
  )

  bot.command(
    'poll',
    safe(async (ctx) => {
      const id = parseId(arg(ctx.match))

      if (id) {
        if (!(await loadSource(db, id))) {
          await ctx.reply('Такого источника нет. Список: /list')
          return
        }
        await ctx.reply(`Опрашиваю источник #${id}...`)
        await ctx.reply(describeOutcome(await poller.pollSource(id)))
        return
      }

      const sources = (await allSources(db)).filter((source) => source.enabled === 1)
      if (sources.length === 0) {
        await ctx.reply('Нет включённых источников.')
        return
      }

      await ctx.reply(`Проверяю ${sources.length} источник(ов)...`)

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
        await ctx.reply('Формат: /link <id источника> <id канала>\nИсточники: /list, каналы: /channels')
        return
      }

      if (!(await loadSource(db, sourceId))) {
        await ctx.reply('Такого источника нет. Список: /list')
        return
      }
      if (!(await loadChannel(db, channelId))) {
        await ctx.reply('Такого канала нет. Список: /channels')
        return
      }

      const exists = await first<{ id: number }>(
        db,
        'SELECT id FROM routes WHERE source_id = ? AND channel_id = ?',
        sourceId,
        channelId,
      )
      if (exists) {
        await ctx.reply('Такая связка уже есть. Список: /routes')
        return
      }

      await run(db, 'INSERT INTO routes (source_id, channel_id) VALUES (?, ?)', sourceId, channelId)

      const row = await first<{ id: number }>(
        db,
        'SELECT id FROM routes WHERE source_id = ? AND channel_id = ?',
        sourceId,
        channelId,
      )
      const id = row?.id ?? 0

      await ctx.reply(
        [
          `Связка #${id} создана.`,
          'Первая проверка источника ничего не опубликует: она запомнит, что уже есть, и дальше пойдут только новые посты.',
          `Настройки: /route ${id}`,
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

      const changed = await run(db, 'DELETE FROM routes WHERE id = ?', id)
      await ctx.reply(changed === 0 ? 'Такой связки нет. Список: /routes' : `Связка #${id} удалена.`)
    }),
  )

  bot.command(
    'routes',
    safe(async (ctx) => {
      const sources = new Map((await allSources(db)).map((source) => [source.id, source]))
      const channels = new Map((await allChannels(db)).map((channel) => [channel.id, channel]))
      await sendLong(ctx, formatRouteList(await allRoutes(db), sources, channels))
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

      const route = await loadRoute(db, id)
      if (!route) {
        await ctx.reply('Такой связки нет. Список: /routes')
        return
      }

      await ctx.reply(
        formatRouteDetail(
          route,
          (await loadSource(db, route.source_id)) ?? undefined,
          (await loadChannel(db, route.channel_id)) ?? undefined,
        ),
      )
    }),
  )

  bot.command(
    'stop',
    safe(async (ctx) => {
      await updateFilters(ctx, db, arg(ctx.match), (filters, words) => {
        filters.stopWords = words
      }, 'стоп-слова', 'stop')
    }),
  )

  bot.command(
    'need',
    safe(async (ctx) => {
      await updateFilters(ctx, db, arg(ctx.match), (filters, words) => {
        filters.requireWords = words
      }, 'обязательные слова', 'need')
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

      const route = await loadRoute(db, id)
      if (!route) {
        await ctx.reply('Такой связки нет. Список: /routes')
        return
      }

      const filters = parseFilters(route.filters)
      filters.minTextLength = min
      filters.maxTextLength = max
      await run(db, 'UPDATE routes SET filters = ? WHERE id = ?', JSON.stringify(filters), id)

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

      const route = await loadRoute(db, id)
      if (!route) {
        await ctx.reply('Такой связки нет. Список: /routes')
        return
      }

      const filters = parseFilters(route.filters)
      filters.onlyWithMedia = mode === 'on'
      await run(db, 'UPDATE routes SET filters = ? WHERE id = ?', JSON.stringify(filters), id)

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

      const route = await loadRoute(db, id)
      if (!route) {
        await ctx.reply('Такой связки нет. Список: /routes')
        return
      }

      await run(db, "UPDATE routes SET replacements = '[]' WHERE id = ?", id)
      await ctx.reply(`Связка #${id}: замены очищены.`)
    }),
  )

  // ---------- прочее ----------

  bot.command(
    'status',
    safe(async (ctx) => {
      const count = async (sql: string, ...params: unknown[]): Promise<number> => {
        const row = await first<{ n: number }>(db, sql, ...params)
        return row?.n ?? 0
      }
      const since = new Date(Date.now() - 86_400_000).toISOString()

      await ctx.reply(
        formatStatus({
          sources: await count('SELECT COUNT(*) AS n FROM sources'),
          enabled: await count('SELECT COUNT(*) AS n FROM sources WHERE enabled = 1'),
          channels: await count('SELECT COUNT(*) AS n FROM channels'),
          routes: await count('SELECT COUNT(*) AS n FROM routes'),
          posts: await count('SELECT COUNT(*) AS n FROM posts'),
          sent: await count("SELECT COUNT(*) AS n FROM deliveries WHERE status = 'sent'"),
          failed: await count("SELECT COUNT(*) AS n FROM deliveries WHERE status = 'failed'"),
          sentLast24h: await count(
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
  db: D1Database,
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

  let changed = 0
  for (const id of ids) {
    changed += await run(db, 'UPDATE sources SET enabled = ? WHERE id = ?', enabled ? 1 : 0, id)
  }

  await ctx.reply(
    changed === 0
      ? 'Таких источников нет. Список: /list'
      : `Переключено источников: ${changed} → ${enabled ? 'включены' : 'выключены'}.`,
  )
}

async function updateFilters(
  ctx: { reply: (text: string) => Promise<unknown> },
  db: D1Database,
  raw: string,
  apply: (filters: ReturnType<typeof parseFilters>, words: string[]) => void,
  label: string,
  command: string,
): Promise<void> {
  const { head, tail } = splitArg(raw)
  const id = parseId(head)

  if (!id) {
    await ctx.reply(`Формат: /${command} <id связки> <слова через запятую>`)
    return
  }

  const route = await loadRoute(db, id)
  if (!route) {
    await ctx.reply('Такой связки нет. Список: /routes')
    return
  }

  const words = parseWords(tail)
  const filters = parseFilters(route.filters)
  apply(filters, words)
  await run(db, 'UPDATE routes SET filters = ? WHERE id = ?', JSON.stringify(filters), id)

  await ctx.reply(
    words.length === 0
      ? `Связка #${id}: ${label} очищены.`
      : `Связка #${id}: ${label} — ${words.join(', ')}.`,
  )
}

async function addReplacement(
  ctx: { reply: (text: string) => Promise<unknown> },
  db: D1Database,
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

  const route = await loadRoute(db, id)
  if (!route) {
    await ctx.reply('Такой связки нет. Список: /routes')
    return
  }

  const replacements = parseReplacements(route.replacements)
  replacements.push({ from: pair.from, to: pair.to, regex })
  await run(db, 'UPDATE routes SET replacements = ? WHERE id = ?', JSON.stringify(replacements), id)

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

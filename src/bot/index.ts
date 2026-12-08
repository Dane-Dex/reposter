import { Bot, InlineKeyboard } from 'grammy'

import { config, isAdmin } from '../config.js'
import type { DB } from '../db/index.js'
import { log } from '../lib/logger.js'
import type { Poller } from '../scheduler/poller.js'
import { registerCommands } from './commands.js'

const HELP = [
  'Управление целиком здесь, в чате. Панель не нужна.',
  '',
  'Каналы',
  '/channels — список каналов',
  '/channel_add -1001234567890 — добавить канал',
  '/channel_del 1 — убрать канал',
  '',
  'Источники',
  '/add https://vk.com/group — добавить',
  '/list — список с состоянием',
  '/del 2 — удалить',
  '/off 2 — пауза, /on 2 — вернуть',
  '/every 2 10 — интервал в минутах',
  '/poll — проверить всё сейчас',
  '',
  'Доставка',
  '/link 2 1 — источник 2 в канал 1',
  '/routes — все связки',
  '/route 3 — настройки связки',
  '/unlink 3 — разорвать связку',
  '/stop 3 реклама, промокод — стоп-слова',
  '/need 3 космос — обязательные слова',
  '/len 3 100 3000 — длина текста',
  '/media 3 on — только с медиа',
  '/replace 3 промокод => — замена текста',
  '/replace_re 3 #\\S+ => — замена по регулярке',
  '/replace_clear 3 — убрать замены',
  '',
  '/status — сводка',
  '/id — id этого чата',
].join('\n')

export function createBot(db: DB, poller: Poller): Bot {
  const bot = new Bot(config.botToken)

  bot.use(async (ctx, next) => {
    // In a channel the bot only answers /id, so it can report its own chat id.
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

    const greeting = config.publicUrl
      ? `${HELP}\n\nПанель доступна кнопкой ниже.`
      : HELP

    await ctx.reply(greeting, { reply_markup: config.publicUrl ? keyboard : undefined })
  })

  bot.command('help', async (ctx) => {
    await ctx.reply(HELP)
  })

  bot.command('id', async (ctx) => {
    await ctx.reply(`chat_id: ${ctx.chat.id}\nyour_id: ${ctx.from?.id ?? 'unknown'}`)
  })

  registerCommands(bot, db, poller)

  bot.catch((error) => {
    log.error('ошибка бота', error.error)
  })

  return bot
}

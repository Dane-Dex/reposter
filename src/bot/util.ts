import type { Context } from 'grammy'

import { describeError } from '../sources/http.js'

export type Handler = (ctx: Context) => Promise<void>

/** Wraps a handler so a database error becomes a chat message, not a crash. */
export function safe(handler: Handler): Handler {
  return async (ctx) => {
    try {
      await handler(ctx)
    } catch (error) {
      await ctx.reply(`Ошибка: ${describeError(error)}`).catch(() => undefined)
    }
  }
}

/** Telegram rejects messages over 4096 characters, so long lists are split. */
export function chunk(text: string, limit = 3500): string[] {
  const parts: string[] = []
  let rest = text

  while (rest.length > limit) {
    const cut = rest.lastIndexOf('\n', limit)
    const at = cut > 0 ? cut : limit
    parts.push(rest.slice(0, at))
    rest = rest.slice(at).trimStart()
  }

  parts.push(rest)
  return parts
}

/** Splits "реклама, промокод промо" into words. */
export function parseWords(input: string | undefined): string[] {
  if (!input) return []
  return input
    .split(/[,\n]/)
    .map((word) => word.trim())
    .filter(Boolean)
    .slice(0, 100)
}

/** Reads "from => to" used by the replacement commands. */
export function parsePair(input: string | undefined): { from: string; to: string } | null {
  if (!input) return null
  const index = input.indexOf('=>')
  if (index === -1) return null
  const from = input.slice(0, index).trim()
  const to = input.slice(index + 2).trim()
  if (!from) return null
  return { from, to }
}

/** First token of a command argument line, plus whatever follows it. */
export function splitArg(input: string | undefined): { head: string; tail: string } {
  const trimmed = (input ?? '').trim()
  if (!trimmed) return { head: '', tail: '' }
  const space = trimmed.search(/\s/)
  if (space === -1) return { head: trimmed, tail: '' }
  return { head: trimmed.slice(0, space), tail: trimmed.slice(space + 1).trim() }
}

export function parseId(value: string | undefined): number | null {
  if (!value) return null
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null
  return parsed
}

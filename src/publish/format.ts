import type { RawPost } from '../model/types.js'

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Leaves room for the "Источник" footer when a caption is cut. */
const FOOTER_RESERVE = 180

/**
 * Builds the final HTML body. Telegram limits a caption to 1024 characters
 * and a plain message to 4096, so the caller passes the limit.
 */
export function buildMessage(post: RawPost, limit: number): string {
  const title = post.title?.trim() ?? ''
  const body = post.text?.trim() ?? ''
  const raw = [title, body].filter(Boolean).join('\n\n')

  const budget = Math.max(0, limit - FOOTER_RESERVE)
  const fits = raw.length <= budget
  const visible = fits ? raw : `${raw.slice(0, Math.max(0, budget)).trimEnd()}…`

  const parts: string[] = []
  if (visible) parts.push(escapeHtml(visible))

  if (post.url) {
    parts.push(`<a href="${escapeHtml(post.url)}">Источник</a>`)
  }

  return parts.join('\n\n')
}

/** Appends the first media link, used when Telegram cannot fetch the media. */
export function withMediaLink(post: RawPost): RawPost {
  const [first] = post.media
  if (!first) return post
  return {
    ...post,
    text: [post.text, first.url].filter(Boolean).join('\n\n'),
  }
}

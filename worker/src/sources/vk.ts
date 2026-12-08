import type { MediaItem, RawPost, SourceRow } from '../model/types'
import { fetchJson } from './http'
import { inspectUrl, toIso, type ParsedSource, type SourceAdapter, type SourceContext } from './types'

const API = 'https://api.vk.com/method'
const API_VERSION = '5.199'

interface VkEnvelope<T> {
  response?: T
  error?: { error_code: number; error_msg: string }
}

interface VkPhotoSize {
  url?: string
  width?: number
  height?: number
}

interface VkAttachment {
  type?: string
  photo?: { sizes?: VkPhotoSize[] }
  video?: { id?: number; owner_id?: number }
  doc?: { url?: string; ext?: string }
  link?: { url?: string }
}

interface VkPost {
  id?: number
  owner_id?: number
  date?: number
  text?: string
  attachments?: VkAttachment[]
  copy_history?: VkPost[]
}

interface VkWall {
  items?: VkPost[]
}

interface VkResolved {
  object_id?: number
  type?: string
}

function requireToken(ctx: SourceContext): string {
  if (!ctx.cfg.vkToken) {
    throw new Error('Источник VK недоступен: не задан секрет VK_TOKEN')
  }
  return ctx.cfg.vkToken
}

async function call<T>(ctx: SourceContext, method: string, params: Record<string, string>): Promise<T> {
  const search = new URLSearchParams({ ...params, access_token: requireToken(ctx), v: API_VERSION })
  const payload = await fetchJson<VkEnvelope<T>>(`${API}/${method}?${search.toString()}`)
  if (payload.error) {
    throw new Error(`VK API: ${payload.error.error_msg} (код ${payload.error.error_code})`)
  }
  if (payload.response === undefined) {
    throw new Error(`VK API: пустой ответ ${method}`)
  }
  return payload.response
}

function bestPhoto(sizes: VkPhotoSize[] | undefined): string | null {
  if (!sizes || sizes.length === 0) return null
  let best: VkPhotoSize | null = null
  for (const size of sizes) {
    if (!size.url) continue
    const area = (size.width ?? 0) * (size.height ?? 0)
    const bestArea = (best?.width ?? 0) * (best?.height ?? 0)
    if (!best || area > bestArea) best = size
  }
  return best?.url ?? null
}

function collect(post: VkPost): { media: MediaItem[]; links: string[] } {
  const media: MediaItem[] = []
  const links: string[] = []

  for (const attachment of post.attachments ?? []) {
    if (attachment.type === 'photo') {
      const url = bestPhoto(attachment.photo?.sizes)
      if (url) media.push({ type: 'photo', url })
    } else if (attachment.type === 'video' && attachment.video?.id) {
      const owner = attachment.video.owner_id ?? post.owner_id ?? 0
      links.push(`https://vk.com/video${owner}_${attachment.video.id}`)
    } else if (attachment.type === 'doc') {
      const url = attachment.doc?.url
      if (url && attachment.doc?.ext === 'gif') media.push({ type: 'gif', url })
      else if (url) links.push(url)
    } else if (attachment.type === 'link' && attachment.link?.url) {
      links.push(attachment.link.url)
    }
  }

  return { media, links }
}

function toPost(post: VkPost): RawPost | null {
  if (!post.id || !post.owner_id) return null

  const source = post.copy_history?.[0]
  const body = post.text?.trim() || source?.text?.trim() || ''
  const { media, links } = collect(body ? post : (source ?? post))

  const parts = [body]
  if (links.length > 0) parts.push(links.join('\n'))

  return {
    externalId: `vk:${post.owner_id}_${post.id}`,
    url: `https://vk.com/wall${post.owner_id}_${post.id}`,
    text: parts.filter(Boolean).join('\n\n') || undefined,
    media: media.slice(0, 10),
    publishedAt: post.date ? toIso(post.date) : undefined,
  }
}

function ownerFromInput(input: string): { ownerId: number; screenName: string } | null {
  const info = inspectUrl(input)
  if (!info) return null
  if (!/(^|\.)vk\.(com|ru)$/.test(info.host)) return null

  const first = info.parts[0]
  if (!first) return null

  const wall = /^wall(-?\d+)_\d+$/.exec(first)
  if (wall?.[1]) return { ownerId: Number(wall[1]), screenName: first }

  const club = /^(?:club|public)(\d+)$/.exec(first)
  if (club?.[1]) return { ownerId: -Number(club[1]), screenName: first }

  const user = /^id(\d+)$/.exec(first)
  if (user?.[1]) return { ownerId: Number(user[1]), screenName: first }

  return { ownerId: 0, screenName: first }
}

export const vkAdapter: SourceAdapter = {
  kind: 'vk',

  match(input: string): boolean {
    return ownerFromInput(input) !== null
  },

  async parse(input: string, ctx: SourceContext): Promise<ParsedSource> {
    const parsed = ownerFromInput(input)
    if (!parsed) throw new Error('Не понял ссылку VK. Пример: https://vk.com/somegroup')

    let ownerId = parsed.ownerId

    if (ownerId === 0) {
      const resolved = await call<VkResolved | VkResolved[]>(ctx, 'utils.resolveScreenName', {
        screen_name: parsed.screenName,
      })
      const hit = Array.isArray(resolved) ? resolved[0] : resolved
      if (!hit?.object_id) {
        throw new Error('VK не нашёл такую группу или страницу')
      }
      ownerId = hit.type === 'group' ? -Math.abs(hit.object_id) : hit.object_id
    }

    return {
      kind: 'vk',
      externalId: String(ownerId),
      url: `https://vk.com/${parsed.screenName}`,
      title: parsed.screenName,
    }
  },

  async fetch(source: SourceRow, ctx: SourceContext): Promise<RawPost[]> {
    const wall = await call<VkWall>(ctx, 'wall.get', {
      owner_id: source.external_id,
      count: '20',
      filter: 'owner',
    })

    const posts: RawPost[] = []
    for (const item of wall.items ?? []) {
      const post = toPost(item)
      if (post) posts.push(post)
    }
    return posts
  },
}

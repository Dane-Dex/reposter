import type { Config } from '../env'
import type { MediaItem, RawPost, SourceRow } from '../model/types'
import { fetchJson } from './http'
import { inspectUrl, toIso, type ParsedSource, type SourceAdapter, type SourceContext } from './types'

interface RedditMedia {
  reddit_video?: { fallback_url?: string }
}

interface RedditPreviewImage {
  source?: { url?: string }
}

interface RedditGalleryItem {
  media_id?: string
}

interface RedditGalleryMeta {
  s?: { u?: string }
}

interface RedditPostData {
  name?: string
  title?: string
  selftext?: string
  permalink?: string
  url_overridden_by_dest?: string
  is_video?: boolean
  post_hint?: string
  created_utc?: number
  media?: RedditMedia
  preview?: { images?: RedditPreviewImage[] }
  is_gallery?: boolean
  gallery_data?: { items?: RedditGalleryItem[] }
  media_metadata?: Record<string, RedditGalleryMeta>
}

interface RedditListing {
  data?: { children?: Array<{ data?: RedditPostData }> }
}

let cachedToken: { value: string; expiresAt: number } | null = null

async function getToken(cfg: Config): Promise<string | null> {
  if (!cfg.redditClientId || !cfg.redditClientSecret) return null
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value

  const basic = btoa(`${cfg.redditClientId}:${cfg.redditClientSecret}`)
  const payload = await fetchJson<{ access_token?: string; expires_in?: number }>(
    'https://www.reddit.com/api/v1/access_token',
    {
      method: 'POST',
      body: 'grant_type=client_credentials',
      headers: {
        authorization: `Basic ${basic}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      userAgent: cfg.redditUserAgent,
    },
  )

  if (!payload.access_token) return null
  cachedToken = {
    value: payload.access_token,
    expiresAt: Date.now() + (payload.expires_in ?? 3600) * 1000,
  }
  return cachedToken.value
}

function decode(value: string | undefined): string {
  if (!value) return ''
  return value.replace(/&amp;/g, '&')
}

function isImageUrl(url: string): boolean {
  return /\.(jpe?g|png|webp|gif)$/i.test(url.split('?')[0] ?? url)
}

function pickMedia(data: RedditPostData): MediaItem[] {
  const media: MediaItem[] = []

  if (data.is_gallery && data.media_metadata && data.gallery_data?.items) {
    for (const item of data.gallery_data.items) {
      const meta = item.media_id ? data.media_metadata[item.media_id] : undefined
      const url = decode(meta?.s?.u)
      if (url) media.push({ type: 'photo', url })
    }
  }

  if (media.length === 0) {
    const videoUrl = decode(data.media?.reddit_video?.fallback_url)
    if (data.is_video && videoUrl) {
      media.push({ type: 'video', url: videoUrl })
    } else {
      const direct = decode(data.url_overridden_by_dest)
      if (direct && isImageUrl(direct)) {
        media.push({ type: direct.endsWith('.gif') ? 'gif' : 'photo', url: direct })
      } else {
        const preview = decode(data.preview?.images?.[0]?.source?.url)
        if (preview) media.push({ type: 'photo', url: preview })
      }
    }
  }

  return media.slice(0, 10)
}

function toPost(data: RedditPostData): RawPost | null {
  const externalId = data.name
  if (!externalId) return null

  const permalink = data.permalink ? `https://www.reddit.com${data.permalink}` : undefined
  const selftext = (data.selftext ?? '').trim()

  return {
    externalId: `reddit:${externalId}`,
    url: permalink,
    title: data.title?.trim() || undefined,
    text: selftext || data.url_overridden_by_dest || undefined,
    media: pickMedia(data),
    publishedAt: data.created_utc ? toIso(data.created_utc) : undefined,
  }
}

function subredditPath(input: string): string | null {
  const info = inspectUrl(input)
  if (!info) return null
  if (!/(^|\.)reddit\.com$/.test(info.host)) return null

  const [head, second] = info.parts
  if (!head || !second) return null

  const segment = second.replace(/\.json$/i, '')
  if (!segment) return null

  if (head === 'r') return `r/${segment}`
  if (head === 'user' || head === 'u') return `user/${segment}`
  return null
}

function authHeaders(cfg: Config, token: string | null): Record<string, string> {
  return token ? { authorization: `Bearer ${token}` } : {}
}

export const redditAdapter: SourceAdapter = {
  kind: 'reddit',

  match(input: string): boolean {
    return subredditPath(input) !== null
  },

  async parse(input: string, ctx: SourceContext): Promise<ParsedSource> {
    const path = subredditPath(input)
    if (!path) throw new Error('Не понял ссылку. Пример: https://www.reddit.com/r/aww')

    const token = await getToken(ctx.cfg)
    const base = token ? 'https://oauth.reddit.com' : 'https://www.reddit.com'
    const suffix = token ? '' : '.json'
    const listing = await fetchJson<{ data?: { display_name?: string } }>(
      `${base}/${path}/about${suffix}?raw_json=1`,
      { headers: authHeaders(ctx.cfg, token), userAgent: ctx.cfg.redditUserAgent },
    )

    return {
      kind: 'reddit',
      externalId: path.toLowerCase(),
      url: `https://www.reddit.com/${path}`,
      title: listing.data?.display_name
        ? `${path.startsWith('r/') ? 'r/' : 'u/'}${listing.data.display_name}`
        : path,
    }
  },

  async fetch(source: SourceRow, ctx: SourceContext): Promise<RawPost[]> {
    const token = await getToken(ctx.cfg)
    const base = token ? 'https://oauth.reddit.com' : 'https://www.reddit.com'
    const suffix = token ? '' : '.json'
    const path = source.external_id
    const sort = path.startsWith('user/') ? 'submitted?sort=new&' : 'new?'

    const listing = await fetchJson<RedditListing>(
      `${base}/${path}/${sort}limit=25&raw_json=1${suffix}`,
      { headers: authHeaders(ctx.cfg, token), userAgent: ctx.cfg.redditUserAgent },
    )

    const posts: RawPost[] = []
    for (const child of listing.data?.children ?? []) {
      if (!child?.data) continue
      const post = toPost(child.data)
      if (post) posts.push(post)
    }
    return posts
  },
}

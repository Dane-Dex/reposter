import { XMLParser } from 'fast-xml-parser'

import type { MediaItem, RawPost, SourceRow } from '../model/types.js'
import { fetchText } from './http.js'
import { inspectUrl, type ParsedSource, type SourceAdapter } from './types.js'

type Node = Record<string, unknown>

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
  parseTagValue: false,
  parseAttributeValue: false,
  processEntities: true,
  htmlEntities: true,
  isArray: (name) => name === 'item' || name === 'entry',
})

function asArray(value: unknown): unknown[] {
  if (value === undefined || value === null) return []
  return Array.isArray(value) ? value : [value]
}

function asNodes(value: unknown): Node[] {
  return asArray(value).filter((item): item is Node => typeof item === 'object' && item !== null)
}

/** Text of a parsed tag, tolerant to objects that carry `#text`. */
function text(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  if (value && typeof value === 'object') {
    const inner = (value as Node)['#text']
    if (typeof inner === 'string') return inner
    if (typeof inner === 'number') return String(inner)
  }
  return ''
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
}

export function stripHtml(html: string): string {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|h[1-6]|li|blockquote|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function imagesFromHtml(html: string): string[] {
  const found: string[] = []
  const pattern = /<img[^>]+src=["']([^"']+)["']/gi
  let match = pattern.exec(html)
  while (match) {
    const url = decodeEntities(match[1] ?? '')
    if (/^https?:\/\//i.test(url)) found.push(url)
    match = pattern.exec(html)
  }
  return found
}

function pickLink(item: Node): string {
  const link = item.link
  if (typeof link === 'string') return link
  for (const entry of asArray(link)) {
    if (typeof entry === 'string') return entry
    const node = entry as Node
    const href = node['@_href']
    const rel = node['@_rel']
    if (typeof href === 'string' && (rel === undefined || rel === 'alternate')) return href
  }
  const guid = text(item.guid) || text(item.id)
  return /^https?:\/\//i.test(guid) ? guid : ''
}

function pickDate(item: Node): string | undefined {
  const raw =
    text(item.pubDate) || text(item.published) || text(item.updated) || text(item['dc:date'])
  if (!raw) return undefined
  const date = new Date(raw)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

function pushMedia(target: MediaItem[], type: MediaItem['type'], rawUrl: string): void {
  const url = decodeEntities(rawUrl)
  if (!/^https?:\/\//i.test(url)) return
  if (target.some((item) => item.url === url)) return
  target.push({ type, url })
}

function pickMedia(item: Node, html: string): MediaItem[] {
  const media: MediaItem[] = []

  for (const enclosure of asArray(item.enclosure)) {
    const node = enclosure as Node
    const url = typeof node['@_url'] === 'string' ? node['@_url'] : ''
    const type = typeof node['@_type'] === 'string' ? node['@_type'] : ''
    if (type.startsWith('image/')) pushMedia(media, 'photo', url)
    else if (type.startsWith('video/')) pushMedia(media, 'video', url)
    else if (!type && /\.(jpe?g|png|gif|webp)$/i.test(url)) pushMedia(media, 'photo', url)
  }

  const groups = asNodes(item['media:group'])
  const contents = [...asArray(item['media:content']), ...groups.flatMap((g) => asArray(g['media:content']))]
  for (const content of contents) {
    const node = content as Node
    const url = typeof node['@_url'] === 'string' ? node['@_url'] : ''
    const medium = typeof node['@_medium'] === 'string' ? node['@_medium'] : ''
    const type = typeof node['@_type'] === 'string' ? node['@_type'] : ''
    if (medium === 'image' || type.startsWith('image/')) pushMedia(media, 'photo', url)
    else if (medium === 'video' || type.startsWith('video/')) pushMedia(media, 'video', url)
  }

  for (const thumb of asArray(item['media:thumbnail'])) {
    const node = thumb as Node
    const url = typeof node['@_url'] === 'string' ? node['@_url'] : ''
    pushMedia(media, 'photo', url)
  }

  for (const url of imagesFromHtml(html)) pushMedia(media, 'photo', url)

  return media.slice(0, 10)
}

export function parseFeed(xml: string, fallbackTitle = ''): { title: string; posts: RawPost[] } {
  const doc = parser.parse(xml) as Node

  let channel: Node | undefined
  let items: Node[] = []

  const rss = doc.rss as Node | undefined
  const rdf = doc['rdf:RDF'] as Node | undefined
  const atom = doc.feed as Node | undefined

  if (rss && typeof rss === 'object') {
    channel = asNodes(rss.channel)[0]
    items = asNodes(channel?.item)
  } else if (rdf && typeof rdf === 'object') {
    channel = asNodes(rdf.channel)[0]
    items = asNodes(rdf.item)
  } else if (atom && typeof atom === 'object') {
    channel = atom
    items = asNodes(atom.entry)
  }

  const title = text(channel?.title) || fallbackTitle
  const posts: RawPost[] = []

  for (const item of items) {
    const html = text(item['content:encoded']) || text(item.description) || text(item.content) || text(item.summary)
    const link = pickLink(item)
    const itemTitle = stripHtml(text(item.title))
    const body = stripHtml(html)
    const externalId = text(item.guid) || text(item.id) || link || `${itemTitle}|${pickDate(item) ?? ''}`

    if (!externalId) continue

    posts.push({
      externalId,
      url: link || undefined,
      title: itemTitle || undefined,
      text: body || undefined,
      media: pickMedia(item, html),
      publishedAt: pickDate(item),
    })
  }

  return { title, posts }
}

/** Looks for `<link rel="alternate" type="application/rss+xml">` on an HTML page. */
export function discoverFeedUrl(html: string, pageUrl: string): string | null {
  const pattern = /<link[^>]+>/gi
  let match = pattern.exec(html)
  while (match) {
    const tag = match[0]
    if (/application\/(rss|atom)\+xml/i.test(tag)) {
      const href = /href=["']([^"']+)["']/i.exec(tag)
      if (href?.[1]) {
        try {
          return new URL(decodeEntities(href[1]), pageUrl).toString()
        } catch {
          return null
        }
      }
    }
    match = pattern.exec(html)
  }
  return null
}

export const rssAdapter: SourceAdapter = {
  kind: 'rss',

  match(input: string): boolean {
    const info = inspectUrl(input)
    if (!info) return false
    return !info.host.endsWith('vk.com') && !info.host.endsWith('vk.ru') && !info.host.endsWith('reddit.com')
  },

  async parse(input: string): Promise<ParsedSource> {
    const info = inspectUrl(input)
    if (!info) throw new Error('Это не похоже на ссылку')

    const body = await fetchText(info.url.toString(), {
      headers: { accept: 'application/rss+xml, application/xml, text/xml, text/html;q=0.8, */*;q=0.5' },
    })

    let feedUrl = info.url.toString()
    let xml = body

    if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(body)) {
      const discovered = discoverFeedUrl(body, feedUrl)
      if (!discovered) {
        throw new Error('На странице не нашлась RSS-лента. Дайте прямую ссылку на .xml или /feed')
      }
      feedUrl = discovered
      xml = await fetchText(feedUrl)
    }

    const parsed = parseFeed(xml, info.url.hostname)
    if (parsed.posts.length === 0 && !parsed.title) {
      throw new Error('Лента прочиталась, но в ней нет ни одного поста')
    }

    return {
      kind: 'rss',
      externalId: feedUrl,
      url: feedUrl,
      title: parsed.title || info.url.hostname,
    }
  },

  async fetch(source: SourceRow): Promise<RawPost[]> {
    const xml = await fetchText(source.external_id)
    return parseFeed(xml, source.title ?? '').posts
  },
}

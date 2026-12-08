/** Domains supported by the source adapters. */
export type SourceKind = 'rss' | 'reddit' | 'vk'

export interface MediaItem {
  type: 'photo' | 'video' | 'gif'
  url: string
}

/** A post exactly as an adapter read it, before filters and replacements. */
export interface RawPost {
  externalId: string
  url?: string
  title?: string
  text?: string
  media: MediaItem[]
  publishedAt?: string
}

/** Rows as stored in SQLite. Dates are ISO strings in UTC. */
export interface ChannelRow {
  id: number
  chat_id: string
  title: string | null
  username: string | null
  created_at: string
}

export interface SourceRow {
  id: number
  kind: SourceKind
  url: string
  external_id: string
  title: string | null
  enabled: number
  interval_minutes: number
  cursor: string | null
  last_polled_at: string | null
  last_error: string | null
  created_at: string
}

export interface FilterSettings {
  stopWords: string[]
  requireWords: string[]
  minTextLength: number
  maxTextLength: number
  onlyWithMedia: boolean
}

export interface Replacement {
  from: string
  to: string
  regex?: boolean
}

export interface RouteRow {
  id: number
  source_id: number
  channel_id: number
  enabled: number
  filters: string
  replacements: string
  created_at: string
}

export interface PostRow {
  id: number
  source_id: number
  external_id: string
  url: string | null
  title: string | null
  text: string | null
  media: string
  published_at: string | null
  fetched_at: string
}

export const DEFAULT_FILTERS: FilterSettings = {
  stopWords: [],
  requireWords: [],
  minTextLength: 0,
  maxTextLength: 4096,
  onlyWithMedia: false,
}

/** Parses the JSON column, falling back to defaults on corrupt data. */
export function parseFilters(raw: string | null | undefined): FilterSettings {
  if (!raw) return { ...DEFAULT_FILTERS }
  try {
    const value = JSON.parse(raw) as Partial<FilterSettings>
    return {
      stopWords: Array.isArray(value.stopWords) ? value.stopWords : [],
      requireWords: Array.isArray(value.requireWords) ? value.requireWords : [],
      minTextLength: Number.isFinite(value.minTextLength) ? Number(value.minTextLength) : 0,
      maxTextLength: Number.isFinite(value.maxTextLength) ? Number(value.maxTextLength) : 4096,
      onlyWithMedia: value.onlyWithMedia === true,
    }
  } catch {
    return { ...DEFAULT_FILTERS }
  }
}

/** Parses the JSON column of replacements, dropping malformed entries. */
export function parseReplacements(raw: string | null | undefined): Replacement[] {
  if (!raw) return []
  try {
    const value = JSON.parse(raw) as unknown
    if (!Array.isArray(value)) return []
    return value
      .filter((item): item is Replacement => {
        return (
          typeof item === 'object' &&
          item !== null &&
          typeof (item as Replacement).from === 'string' &&
          typeof (item as Replacement).to === 'string'
        )
      })
      .map((item) => ({ from: item.from, to: item.to, regex: item.regex === true }))
  } catch {
    return []
  }
}

export function parseMedia(raw: string | null | undefined): MediaItem[] {
  if (!raw) return []
  try {
    const value = JSON.parse(raw) as unknown
    if (!Array.isArray(value)) return []
    return value.filter((item): item is MediaItem => {
      return (
        typeof item === 'object' &&
        item !== null &&
        typeof (item as MediaItem).url === 'string' &&
        ['photo', 'video', 'gif'].includes((item as MediaItem).type)
      )
    })
  } catch {
    return []
  }
}

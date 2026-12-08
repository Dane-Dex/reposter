import type { Config } from '../env'
import type { RawPost, SourceKind, SourceRow } from '../model/types'

export interface SourceContext {
  cfg: Config
}

export interface ParsedSource {
  kind: SourceKind
  /** Stable identifier of the feed/group, unique per kind. */
  externalId: string
  /** Human-facing URL we store and show. */
  url: string
  title?: string
}

export interface SourceAdapter {
  kind: SourceKind
  match(input: string): boolean
  parse(input: string, ctx: SourceContext): Promise<ParsedSource>
  fetch(source: SourceRow, ctx: SourceContext): Promise<RawPost[]>
}

export function inspectUrl(input: string): { host: string; parts: string[]; url: URL } | null {
  const trimmed = input.trim()
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    const url = new URL(withScheme)
    const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '')
    const parts = url.pathname.split('/').filter(Boolean)
    return { host, parts, url }
  } catch {
    return null
  }
}

export function toIso(seconds: number): string {
  return new Date(seconds * 1000).toISOString()
}

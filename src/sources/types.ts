import type { RawPost, SourceKind, SourceRow } from '../model/types.js'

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
  /** Returns true when the pasted link belongs to this adapter. */
  match(input: string): boolean
  /** Validates the link against the live source and returns its identity. */
  parse(input: string): Promise<ParsedSource>
  /** Reads the newest posts. Order does not matter; dedupe happens in the poller. */
  fetch(source: SourceRow): Promise<RawPost[]>
}

/** Splits `https://vk.com/foo` into a lowercase host and path parts. */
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

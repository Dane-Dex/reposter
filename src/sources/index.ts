import type { SourceKind, SourceRow } from '../model/types.js'
import { redditAdapter } from './reddit.js'
import { rssAdapter } from './rss.js'
import type { SourceAdapter } from './types.js'
import { vkAdapter } from './vk.js'

/** Order matters: the first adapter that claims the link wins. RSS is the fallback. */
const adapters: SourceAdapter[] = [vkAdapter, redditAdapter, rssAdapter]

export function detectAdapter(input: string): SourceAdapter {
  const adapter = adapters.find((candidate) => candidate.match(input))
  return adapter ?? rssAdapter
}

export function getAdapter(kind: SourceKind): SourceAdapter {
  const adapter = adapters.find((candidate) => candidate.kind === kind)
  if (!adapter) throw new Error(`Неизвестный тип источника: ${kind}`)
  return adapter
}

export async function fetchForSource(source: SourceRow) {
  return getAdapter(source.kind).fetch(source)
}

export type { SourceAdapter } from './types.js'

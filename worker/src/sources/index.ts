import type { SourceKind, SourceRow } from '../model/types'
import { redditAdapter } from './reddit'
import { rssAdapter } from './rss'
import type { SourceAdapter, SourceContext } from './types'
import { vkAdapter } from './vk'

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

export function fetchForSource(source: SourceRow, ctx: SourceContext) {
  return getAdapter(source.kind).fetch(source, ctx)
}

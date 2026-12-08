import type { FilterSettings, RawPost } from '../model/types.js'

/** Text used for length checks and word matching. */
export function postText(post: RawPost): string {
  return [post.title, post.text]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join('\n\n')
}

/**
 * Returns null when the post passes, otherwise a human-readable reason
 * that is stored in the delivery log and shown in the Mini App.
 */
export function checkFilters(post: RawPost, filters: FilterSettings): string | null {
  const text = postText(post)

  if (filters.onlyWithMedia && post.media.length === 0) {
    return 'нет медиа'
  }
  if (text.length < filters.minTextLength) {
    return `текст короче ${filters.minTextLength} символов`
  }
  if (text.length > filters.maxTextLength) {
    return `текст длиннее ${filters.maxTextLength} символов`
  }

  const haystack = text.toLowerCase()

  for (const word of filters.stopWords) {
    const needle = word.trim().toLowerCase()
    if (needle && haystack.includes(needle)) {
      return `стоп-слово «${word.trim()}»`
    }
  }

  const required = filters.requireWords.map((word) => word.trim().toLowerCase()).filter(Boolean)
  if (required.length > 0 && !required.some((word) => haystack.includes(word))) {
    return 'нет ни одного ключевого слова'
  }

  return null
}

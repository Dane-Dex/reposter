import type { Replacement } from '../model/types.js'

/**
 * Applies user replacements in order. A broken regular expression is skipped
 * instead of throwing, so one bad rule cannot stop a whole poll.
 */
export function applyReplacements(text: string, replacements: Replacement[]): string {
  let result = text

  for (const rule of replacements) {
    if (!rule.from) continue

    if (rule.regex) {
      try {
        result = result.replace(new RegExp(rule.from, 'gi'), rule.to)
      } catch {
        continue
      }
    } else {
      result = result.split(rule.from).join(rule.to)
    }
  }

  return result
}

/** Drops leftover runs of blank lines after a replacement removed a block. */
export function tidyWhitespace(text: string): string {
  return text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

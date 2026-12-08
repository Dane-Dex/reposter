import { parseFilters, parseReplacements, type ChannelRow, type RouteRow, type SourceRow } from '../model/types.js'

function shortTime(iso: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatSourceList(
  sources: SourceRow[],
  routesBySource: Map<number, RouteRow[]>,
  channelsById: Map<number, ChannelRow>,
): string {
  if (sources.length === 0) {
    return 'Источников пока нет. Добавьте: /add <ссылка>'
  }

  return sources
    .map((source) => {
      const routes = routesBySource.get(source.id) ?? []
      const targets = routes.map((route) => {
        const channel = channelsById.get(route.channel_id)
        const name = channel?.title ?? channel?.chat_id ?? `канал ${route.channel_id}`
        return route.enabled === 1 ? name : `${name} (выкл)`
      })

      const lines = [
        `${source.id}. [${source.kind}/${source.enabled === 1 ? 'вкл' : 'выкл'}] ${source.title ?? source.url}`,
        `   каждые ${source.interval_minutes} мин · последний опрос ${shortTime(source.last_polled_at)}`,
        targets.length > 0
          ? `   → ${targets.join(', ')}`
          : `   → канала нет. Привяжите: /link ${source.id} <id канала>`,
      ]

      if (source.last_error) {
        lines.push(`   ошибка: ${source.last_error}`)
      }

      return lines.join('\n')
    })
    .join('\n\n')
}

export function formatRouteList(
  routes: RouteRow[],
  sourcesById: Map<number, SourceRow>,
  channelsById: Map<number, ChannelRow>,
): string {
  if (routes.length === 0) {
    return 'Связок нет. Привяжите источник к каналу: /link <id источника> <id канала>'
  }

  return routes
    .map((route) => {
      const source = sourcesById.get(route.source_id)
      const channel = channelsById.get(route.channel_id)
      const from = source?.title ?? source?.url ?? `источник ${route.source_id}`
      const to = channel?.title ?? channel?.chat_id ?? `канал ${route.channel_id}`
      return `${route.id}. ${from} → ${to} ${route.enabled === 1 ? '' : '[выкл]'}`.trim()
    })
    .join('\n')
}

export function formatRouteDetail(
  route: RouteRow,
  source: SourceRow | undefined,
  channel: ChannelRow | undefined,
): string {
  const filters = parseFilters(route.filters)
  const replacements = parseReplacements(route.replacements)

  const from = source?.title ?? source?.url ?? `источник ${route.source_id}`
  const to = channel?.title ?? channel?.chat_id ?? `канал ${route.channel_id}`

  const lines = [
    `Связка ${route.id}: ${from} → ${to}`,
    `Состояние: ${route.enabled === 1 ? 'включена' : 'выключена'}`,
    '',
    'Фильтры:',
    `  стоп-слова: ${filters.stopWords.length > 0 ? filters.stopWords.join(', ') : '—'}`,
    `  обязательные слова: ${filters.requireWords.length > 0 ? filters.requireWords.join(', ') : '—'}`,
    `  длина текста: ${filters.minTextLength}–${filters.maxTextLength}`,
    `  только с медиа: ${filters.onlyWithMedia ? 'да' : 'нет'}`,
  ]

  if (replacements.length === 0) {
    lines.push('', 'Замены: —')
  } else {
    lines.push('', 'Замены:')
    replacements.forEach((rule, index) => {
      const pattern = rule.regex ? `/${rule.from}/` : `«${rule.from}»`
      lines.push(`  ${index + 1}. ${pattern} → «${rule.to}»`)
    })
  }

  return lines.join('\n')
}

export function formatStatus(stats: {
  sources: number
  enabled: number
  channels: number
  routes: number
  posts: number
  sent: number
  failed: number
  sentLast24h: number
}): string {
  return [
    'Сводка',
    `  источников: ${stats.sources} (включено ${stats.enabled})`,
    `  каналов: ${stats.channels}`,
    `  связок: ${stats.routes}`,
    `  постов в базе: ${stats.posts}`,
    `  отправлено: ${stats.sent}, за сутки ${stats.sentLast24h}`,
    `  ошибок доставки: ${stats.failed}`,
  ].join('\n')
}

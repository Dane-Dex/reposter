import { describe, expect, it } from 'vitest'

import type { ChannelRow, RouteRow, SourceRow } from '../model/types.js'
import {
  formatRouteDetail,
  formatRouteList,
  formatSourceList,
  formatStatus,
} from './format.js'
import { chunk, parsePair, parseWords, splitArg } from './util.js'

function source(overrides: Partial<SourceRow> = {}): SourceRow {
  return {
    id: 1,
    kind: 'rss',
    url: 'https://example.com/feed',
    external_id: 'https://example.com/feed',
    title: 'Example Blog',
    enabled: 1,
    interval_minutes: 15,
    cursor: null,
    last_polled_at: null,
    last_error: null,
    created_at: '2026-12-08T09:00:00.000Z',
    ...overrides,
  }
}

function channel(overrides: Partial<ChannelRow> = {}): ChannelRow {
  return {
    id: 1,
    chat_id: '-100123',
    title: 'Мой канал',
    username: 'mychannel',
    created_at: '2026-12-08T09:00:00.000Z',
    ...overrides,
  }
}

function route(overrides: Partial<RouteRow> = {}): RouteRow {
  return {
    id: 3,
    source_id: 1,
    channel_id: 1,
    enabled: 1,
    filters: '{}',
    replacements: '[]',
    created_at: '2026-12-08T09:00:00.000Z',
    ...overrides,
  }
}

describe('formatSourceList', () => {
  it('подсказывает, что делать, когда источников нет', () => {
    expect(formatSourceList([], new Map(), new Map())).toContain('/add')
  })

  it('показывает канал, к которому привязан источник', () => {
    const text = formatSourceList(
      [source()],
      new Map([[1, [route()]]]),
      new Map([[1, channel()]]),
    )
    expect(text).toContain('Example Blog')
    expect(text).toContain('Мой канал')
    expect(text).toContain('каждые 15 мин')
  })

  it('подсказывает /link, если связки нет', () => {
    const text = formatSourceList([source()], new Map(), new Map())
    expect(text).toContain('/link 1')
  })

  it('выводит текст ошибки источника', () => {
    const text = formatSourceList([source({ last_error: 'HTTP 404' })], new Map(), new Map())
    expect(text).toContain('HTTP 404')
  })
})

describe('formatRouteList', () => {
  it('сообщает, что связок нет', () => {
    expect(formatRouteList([], new Map(), new Map())).toContain('/link')
  })

  it('показывает направление источник → канал', () => {
    const text = formatRouteList(
      [route()],
      new Map([[1, source()]]),
      new Map([[1, channel()]]),
    )
    expect(text).toBe('3. Example Blog → Мой канал')
  })
})

describe('formatRouteDetail', () => {
  it('печатает фильтры и замены', () => {
    const text = formatRouteDetail(
      route({
        filters: JSON.stringify({
          stopWords: ['реклама'],
          requireWords: [],
          minTextLength: 100,
          maxTextLength: 3000,
          onlyWithMedia: true,
        }),
        replacements: JSON.stringify([{ from: 'промокод', to: '', regex: false }]),
      }),
      source(),
      channel(),
    )

    expect(text).toContain('Связка 3')
    expect(text).toContain('реклама')
    expect(text).toContain('100–3000')
    expect(text).toContain('только с медиа: да')
    expect(text).toContain('«промокод»')
  })

  it('переживает битый JSON в настройках', () => {
    const text = formatRouteDetail(route({ filters: '{oops', replacements: 'нет' }), source(), channel())
    expect(text).toContain('Связка 3')
    expect(text).toContain('Замены: —')
  })
})

describe('formatStatus', () => {
  it('собирает сводку', () => {
    const text = formatStatus({
      sources: 2,
      enabled: 1,
      channels: 1,
      routes: 3,
      posts: 10,
      sent: 9,
      failed: 1,
      sentLast24h: 4,
    })
    expect(text).toContain('источников: 2 (включено 1)')
    expect(text).toContain('ошибок доставки: 1')
  })
})

describe('parseWords', () => {
  it('режет по запятой и убирает пустые', () => {
    expect(parseWords('реклама, промокод ,,')).toEqual(['реклама', 'промокод'])
  })

  it('возвращает пустой массив для пустого ввода', () => {
    expect(parseWords(undefined)).toEqual([])
  })
})

describe('parsePair', () => {
  it('разбирает «что => на что»', () => {
    expect(parsePair('промокод => скидка')).toEqual({ from: 'промокод', to: 'скидка' })
  })

  it('разрешает пустую правую часть', () => {
    expect(parsePair('#тег =>')).toEqual({ from: '#тег', to: '' })
  })

  it('возвращает null без разделителя', () => {
    expect(parsePair('промокод')).toBeNull()
  })
})

describe('splitArg', () => {
  it('делит на голову и хвост', () => {
    expect(splitArg('3 реклама, промокод')).toEqual({ head: '3', tail: 'реклама, промокод' })
  })

  it('работает без хвоста', () => {
    expect(splitArg('3')).toEqual({ head: '3', tail: '' })
  })
})

describe('chunk', () => {
  it('не превышает лимит и не теряет текст', () => {
    const text = Array.from({ length: 200 }, (_, index) => `строка ${index}`).join('\n')
    const parts = chunk(text, 200)
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) {
      expect(part.length).toBeLessThanOrEqual(200)
    }
    expect(parts.join('\n')).toContain('строка 199')
  })

  it('короткий текст отдаёт одним куском', () => {
    expect(chunk('привет')).toEqual(['привет'])
  })
})

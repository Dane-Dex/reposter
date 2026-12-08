import { describe, expect, it } from 'vitest'

import { DEFAULT_FILTERS, type RawPost } from '../model/types.js'
import { checkFilters, postText } from './filters.js'

function post(overrides: Partial<RawPost> = {}): RawPost {
  return {
    externalId: 'post-1',
    title: 'Заголовок',
    text: 'Обычный текст поста',
    media: [],
    ...overrides,
  }
}

describe('postText', () => {
  it('склеивает заголовок и текст', () => {
    expect(postText(post())).toBe('Заголовок\n\nОбычный текст поста')
  })

  it('пропускает пустые части', () => {
    expect(postText(post({ title: '  ', text: 'только текст' }))).toBe('только текст')
  })
})

describe('checkFilters', () => {
  it('пропускает пост с настройками по умолчанию', () => {
    expect(checkFilters(post(), DEFAULT_FILTERS)).toBeNull()
  })

  it('ловит стоп-слово без учёта регистра', () => {
    const filters = { ...DEFAULT_FILTERS, stopWords: ['РЕКЛАМА'] }
    expect(checkFilters(post({ text: 'Это реклама курса' }), filters)).toContain('стоп-слово')
  })

  it('требует хотя бы одно ключевое слово', () => {
    const filters = { ...DEFAULT_FILTERS, requireWords: ['космос', 'науки'] }
    expect(checkFilters(post({ text: 'Про политику' }), filters)).toContain('ключевого слова')
    expect(checkFilters(post({ text: 'Новости науки' }), filters)).toBeNull()
  })

  it('режет слишком короткий текст', () => {
    const filters = { ...DEFAULT_FILTERS, minTextLength: 50 }
    expect(checkFilters(post(), filters)).toContain('короче')
  })

  it('режет слишком длинный текст', () => {
    const filters = { ...DEFAULT_FILTERS, maxTextLength: 5 }
    expect(checkFilters(post(), filters)).toContain('длиннее')
  })

  it('требует медиа, когда включён onlyWithMedia', () => {
    const filters = { ...DEFAULT_FILTERS, onlyWithMedia: true }
    expect(checkFilters(post(), filters)).toBe('нет медиа')
    expect(checkFilters(post({ media: [{ type: 'photo', url: 'https://x/y.jpg' }] }), filters)).toBeNull()
  })

  it('проверяет длину по заголовку и тексту вместе', () => {
    const filters = { ...DEFAULT_FILTERS, minTextLength: 30 }
    const short = post({ title: 'a', text: 'b' })
    expect(checkFilters(short, filters)).not.toBeNull()
  })
})

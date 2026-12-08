import { describe, expect, it } from 'vitest'

import type { Replacement } from '../model/types.js'
import { applyReplacements, tidyWhitespace } from './replace.js'

describe('applyReplacements', () => {
  it('заменяет простые вхождения', () => {
    const rules: Replacement[] = [{ from: 'промокод', to: '' }]
    expect(applyReplacements('Скидка по промокоду', rules)).toBe('Скидка по у')
  })

  it('заменяет все вхождения, а не первое', () => {
    const rules: Replacement[] = [{ from: 'да', to: 'нет' }]
    expect(applyReplacements('да да да', rules)).toBe('нет нет нет')
  })

  it('поддерживает регулярные выражения в режиме без учёта регистра', () => {
    const rules: Replacement[] = [{ from: '#\\S+', to: '', regex: true }]
    expect(applyReplacements('Пост #тег #ещё', rules).trim()).toBe('Пост')
  })

  it('пропускает сломанную регулярку и продолжает работу', () => {
    const rules: Replacement[] = [
      { from: '([', to: 'x', regex: true },
      { from: 'плохо', to: 'хорошо' },
    ]
    expect(applyReplacements('было плохо', rules)).toBe('было хорошо')
  })

  it('не падает на пустом правиле', () => {
    const rules: Replacement[] = [{ from: '', to: 'x' }]
    expect(applyReplacements('текст', rules)).toBe('текст')
  })
})

describe('tidyWhitespace', () => {
  it('убирает лишние пустые строки', () => {
    expect(tidyWhitespace('a\n\n\n\nb')).toBe('a\n\nb')
  })

  it('убирает хвостовые пробелы', () => {
    expect(tidyWhitespace('a   \nb')).toBe('a\nb')
  })
})

import { describe, expect, it } from 'vitest'

import { signInitData, verifyInitData } from './auth.js'

const TOKEN = '123456:TEST-token-for-unit-tests'

describe('verifyInitData', () => {
  it('принимает корректно подписанные данные', () => {
    const initData = signInitData({ id: 42, first_name: 'Иван', username: 'ivan' }, TOKEN)
    const user = verifyInitData(initData, TOKEN)
    expect(user?.id).toBe(42)
    expect(user?.username).toBe('ivan')
  })

  it('отклоняет подпись с чужим токеном', () => {
    const initData = signInitData({ id: 42 }, TOKEN)
    expect(verifyInitData(initData, '999:OTHER')).toBeNull()
  })

  it('отклоняет подделанный идентификатор', () => {
    const initData = signInitData({ id: 42 }, TOKEN)
    const params = new URLSearchParams(initData)
    params.set('user', JSON.stringify({ id: 43 }))
    expect(verifyInitData(params.toString(), TOKEN)).toBeNull()
  })

  it('отклоняет устаревшие данные', () => {
    const old = Math.floor(Date.now() / 1000) - 90_000
    const initData = signInitData({ id: 42 }, TOKEN, old)
    expect(verifyInitData(initData, TOKEN)).toBeNull()
  })

  it('отклоняет пустую строку', () => {
    expect(verifyInitData('', TOKEN)).toBeNull()
  })
})

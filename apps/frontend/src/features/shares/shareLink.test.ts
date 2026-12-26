import { describe, expect, it } from 'vitest'
import { isLocalLink, shareLink } from './shareLink'

describe('share links', () => {
  it('start with the public address, or the one the browser has open', () => {
    expect(shareLink({ enabled: true, publicUrl: 'https://mail.example.test' }, 'token', 'http://localhost:8025')).toBe('https://mail.example.test/s/token')
    expect(shareLink({ enabled: true, publicUrl: null }, 'token', 'http://192.0.2.4:8025')).toBe('http://192.0.2.4:8025/s/token')
  })

  it('say when only this computer can open them', () => {
    for (const host of ['localhost:8025', 'mail.localhost', '127.0.0.1:8025', '127.1.2.3', '[::1]:8025']) {
      expect(isLocalLink(`http://${host}/s/token`), host).toBe(true)
    }
    for (const host of ['mail.example.test', '192.168.1.4:8025', 'localhost.example.test']) {
      expect(isLocalLink(`http://${host}/s/token`), host).toBe(false)
    }
  })
})

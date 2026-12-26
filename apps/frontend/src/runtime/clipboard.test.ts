import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyText } from './clipboard'

afterEach(() => vi.unstubAllGlobals())

describe('copying text', () => {
  it('uses the Clipboard API where the browser offers it', async () => {
    const writeText = vi.fn(async () => undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    await copyText('link')
    expect(writeText).toHaveBeenCalledWith('link')
  })

  it('falls back to the copy command over plain HTTP and reports when that fails too', async () => {
    const page = new EventTarget()
    const setData = vi.fn()
    vi.stubGlobal('navigator', {})
    vi.stubGlobal('document', Object.assign(page, {
      /**
       * Raise the copy event as a browser does.
       */
      execCommand: () => page.dispatchEvent(Object.assign(new Event('copy'), { clipboardData: { setData } }))
    }))
    await copyText('link')
    expect(setData).toHaveBeenCalledWith('text/plain', 'link')

    vi.stubGlobal('document', Object.assign(new EventTarget(), { execCommand: () => false }))
    await expect(copyText('link')).rejects.toThrow('Clipboard unavailable')
  })
})

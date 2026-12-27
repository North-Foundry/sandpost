// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { nextTick, shallowRef } from 'vue'
import type { MessageDetail } from '@/api/contracts'
import { contentIdentifier, embedAttachedImages } from './embeddedImages'
import { createEmailPreviewDocument } from './previewLayout'
import { useEmailPreviewDocument } from './useEmailPreviewDocument'

const LOGO = 'data:image/png;base64,AQID'
const loadLogo = async () => new Uint8Array([1, 2, 3])

/**
 * Describe a message whose attachments all have a Content-ID.
 */
function messageWith(...attachments: [identifier: string, contentType: string, size?: number][]) {
  return {
    attachments: attachments.map(([, contentType, size = 3]) => ({ filename: null, contentType, size })),
    inlineAttachments: new Map(attachments.map(([identifier], index) => [identifier, index]))
  }
}

/**
 * Embed the images of one email body and parse the result as the preview does.
 */
async function embed(html: string, message = messageWith(['logo@x', 'image/png']), load = loadLogo as (index: number) => Promise<Uint8Array>) {
  const result = await embedAttachedImages(createEmailPreviewDocument(html), message, load)
  return { result, email: new DOMParser().parseFromString(result, 'text/html') }
}

describe('contentIdentifier', () => {
  it('reads cid URLs without regard to the case of the scheme and decodes escapes', () => {
    expect(contentIdentifier('cid:logo@x')).toBe('logo@x')
    expect(contentIdentifier(' CID:Logo%2B1@x ')).toBe('Logo+1@x')
    expect(contentIdentifier('cid:100%')).toBe('100%')
    expect(contentIdentifier('https://x.test/cid:logo')).toBeNull()
  })
})

describe('embedAttachedImages', () => {
  it('replaces image, background and SVG references, reading each attachment once', async () => {
    const load = vi.fn(loadLogo)
    const { email } = await embed('<img src="cid:logo@x"><img src=\'CID:logo%40x\'><table background="cid:logo@x"><tr><td>a</td></tr></table><svg><image href="cid:logo@x"/><image xlink:href="cid:logo@x"/></svg>', undefined, load)
    expect([...email.querySelectorAll('img')].map((image) => image.getAttribute('src'))).toEqual([LOGO, LOGO])
    expect(email.querySelector('table')?.getAttribute('background')).toBe(LOGO)
    expect([...email.querySelectorAll('image')].map((image) => image.getAttribute('href') ?? image.getAttribute('xlink:href'))).toEqual([LOGO, LOGO])
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('replaces only the url() values of styles and keeps the rest as written', async () => {
    const { email } = await embed('<style><!-- .a{mso-x:1;background:url(cid:logo@x) no-repeat} @media screen{.b{background:url( "cid:logo@x" )}} .c::after{content:"cid:logo@x"} --></style><p style="color:red;background:url(\'cid:logo@x\')">a</p>')
    expect(email.querySelector('body style')?.textContent).toBe(`<!-- .a{mso-x:1;background:url("${LOGO}") no-repeat} @media screen{.b{background:url( "${LOGO}" )}} .c::after{content:"cid:logo@x"} -->`)
    expect(email.querySelector('p')?.getAttribute('style')).toBe(`color:red;background:url("${LOGO}")`)
  })

  it('leaves text, links, remote images and unknown references alone, and keeps the policy first', async () => {
    const { result, email } = await embed('<a href="cid:logo@x">src="cid:logo@x"</a><img id="known" src="cid:logo@x"><img id="unknown" src="cid:missing"><img id="remote" src="https://x.test/a.png">')
    expect(email.querySelector('a')?.outerHTML).toBe('<a href="cid:logo@x">src="cid:logo@x"</a>')
    expect(email.querySelector('#unknown')?.getAttribute('src')).toBe('cid:missing')
    expect(email.querySelector('#remote')?.getAttribute('src')).toBe('https://x.test/a.png')
    expect(result.startsWith('<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy"')).toBe(true)
  })

  it('returns the same document when nothing can be replaced', async () => {
    const load = vi.fn(loadLogo)
    const html = '<p>unclosed<img src="cid:logo@x">'
    const wrapped = createEmailPreviewDocument(html)
    expect((await embed(html, messageWith(), load)).result).toBe(wrapped)
    expect((await embed(html, messageWith(['logo@x', 'text/html']), load)).result).toBe(wrapped)
    expect((await embed('<p>text</p>', undefined, load)).result).toBe(createEmailPreviewDocument('<p>text</p>'))
    expect(load).not.toHaveBeenCalled()
  })

  it('shows the other images when one cannot be read', async () => {
    const { email } = await embed('<img src="cid:broken"><img src="cid:logo@x">', messageWith(['broken', 'image/png'], ['logo@x', 'application/octet-stream']), async (index) => {
      if (index === 0) throw new Error('gone')
      return loadLogo()
    })
    expect([...email.querySelectorAll('img')].map((image) => image.getAttribute('src'))).toEqual(['cid:broken', 'data:application/octet-stream;base64,AQID'])
  })

  it('stops repeating a large image before the document outgrows the preview', async () => {
    const size = 4 * 1024 * 1024
    const { result, email } = await embed('<img src="cid:logo@x">'.repeat(5), messageWith(['logo@x', 'image/png', size]), async () => new Uint8Array(size))
    expect([...email.querySelectorAll('img')].filter((image) => image.getAttribute('src')?.startsWith('data:'))).toHaveLength(2)
    expect(result.length).toBeLessThan(16 * 1024 * 1024)
  })
})

describe('useEmailPreviewDocument', () => {
  /**
   * Build a message that shows its only attachment.
   */
  const detail = (id: string): MessageDetail => ({
    ...messageWith(['logo@x', 'image/png']), id, subject: '', from: [], to: [], cc: [], receivedAt: 0,
    text: '', html: `<p>${id}</p><img src="cid:logo@x">`, headers: {}, htmlGenerated: false
  })

  it('waits for the images and discards those of a message left meanwhile', async () => {
    const reads = new Map<string, (bytes: Uint8Array) => void>()
    const message = shallowRef<MessageDetail | null>(detail('first'))
    const shown = useEmailPreviewDocument(message, (id) => new Promise((resolve) => { reads.set(id, resolve) }))
    expect(shown.value).toBe('')
    message.value = detail('second')
    await nextTick()
    reads.get('second')!(new Uint8Array([1, 2, 3]))
    await vi.waitFor(() => expect(shown.value).toContain('<p>second</p>'))
    expect(shown.value).toContain(LOGO)
    reads.get('first')!(new Uint8Array([1, 2, 3]))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(shown.value).toContain('<p>second</p>')
  })

  it('shows an email without attached images at once', async () => {
    const message = shallowRef<MessageDetail | null>({ ...detail('plain'), inlineAttachments: new Map() })
    const shown = useEmailPreviewDocument(message, loadLogo)
    expect(shown.value).toBe(createEmailPreviewDocument(message.value!.html))
    message.value = null
    await nextTick()
    expect(shown.value).toBe('')
  })
})

import { createApp } from 'vue'
import { expect, test, vi } from 'vitest'
import { reportErrors } from './errorReports'

test('errors of components and of the page are reported once each', () => {
  const send = vi.fn(async () => {})
  const printed = vi.spyOn(console, 'error').mockImplementation(() => {})
  const page = new EventTarget() as Window
  const app = createApp({})
  reportErrors(app, send, page)

  const failure = new TypeError('broken')
  app.config.errorHandler!(failure, null, 'render function')
  page.dispatchEvent(Object.assign(new Event('error'), { error: failure }))
  page.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: 'refused' }))

  expect(send.mock.calls).toEqual([
    ['Vue render function: TypeError: broken', failure.stack],
    ['Uncaught error: TypeError: broken', failure.stack],
    ['Unhandled rejection: refused', undefined]
  ])
  expect(printed).toHaveBeenCalledWith(failure)
  printed.mockRestore()
})

test('a report that fails stays silent', async () => {
  const page = new EventTarget() as Window
  reportErrors(createApp({}), async () => { throw new Error('offline') }, page)
  page.dispatchEvent(Object.assign(new Event('error'), { message: 'lost' }))
  await Promise.resolve()
})

test('the harmless notice of a resize is not an error', () => {
  const send = vi.fn(async () => {})
  const page = new EventTarget() as Window
  reportErrors(createApp({}), send, page)
  page.dispatchEvent(Object.assign(new Event('error'), { message: 'ResizeObserver loop completed with undelivered notifications.' }))
  expect(send).not.toHaveBeenCalled()
})

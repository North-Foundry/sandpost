import assert from 'node:assert/strict'
import type { MessageBoxOptions, MessageBoxReturnValue } from 'electron'
import { test } from 'vitest'
import { menuLabels, type MenuLocale } from '../src/main/menu-labels'
import { noticeLabels, QuitNotice } from '../src/main/quit-notice'

/**
 * Build a notice whose dialog gives the answers listed, recording what follows.
 */
function setup(answers: MessageBoxReturnValue[], needed = true) {
  const calls: unknown[][] = []
  const shown: MessageBoxOptions[] = []
  const notice = new QuitNotice({
    needed: () => needed,
    locale: () => 'it',
    opensAtLogin: () => false,
    show: async (options) => {
      shown.push(options)
      return answers.shift()!
    },
    answered: (openAtLogin) => {
      needed = false
      calls.push(['answered', openAtLogin])
    },
    quit: () => calls.push(['quit']),
  })
  return { notice, calls, shown }
}

test('the first quit asks about login, and later ones do not', async () => {
  const { notice, calls, shown } = setup([{ response: 0, checkboxChecked: true }])
  await notice.quit()
  await notice.quit()
  assert.equal(shown.length, 1)
  assert.equal(shown[0].checkboxLabel, 'Avvia Sandpost in background all’accesso')
  assert.equal(shown[0].checkboxChecked, false)
  assert.deepEqual(calls, [['answered', true], ['quit'], ['quit']])
})

test('cancelling neither quits nor changes anything, and asks again', async () => {
  const { notice, calls, shown } = setup([{ response: 1, checkboxChecked: true }, { response: 0, checkboxChecked: false }])
  await notice.quit()
  assert.deepEqual(calls, [])
  await notice.quit()
  assert.equal(shown.length, 2)
  assert.deepEqual(calls, [['answered', false], ['quit']])
})

test('quitting again while the notice is open does not repeat it', async () => {
  const { notice, calls, shown } = setup([{ response: 0, checkboxChecked: false }])
  await Promise.all([notice.quit(), notice.quit()])
  assert.equal(shown.length, 1)
  assert.deepEqual(calls, [['answered', false], ['quit']])
})

test('nothing is said when quitting stops the server', async () => {
  const { notice, calls, shown } = setup([], false)
  await notice.quit()
  assert.equal(shown.length, 0)
  assert.deepEqual(calls, [['quit']])
})

test('the notice names the menu item as the menu does', () => {
  for (const [locale, labels] of Object.entries(noticeLabels)) {
    assert.ok(labels.detail.includes(menuLabels[locale as MenuLocale].quitCompletely), locale)
  }
})

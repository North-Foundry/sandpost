import { expect, test } from 'vitest'
import { LOGIN_STARTS } from '@/api/desktop'
import { loginStartsFor } from './steps'

test('starting in the background is offered only when the server outlives the app', () => {
  expect(loginStartsFor(LOGIN_STARTS, true)).toEqual(['off', 'background', 'window'])
  expect(loginStartsFor(LOGIN_STARTS, false)).toEqual(['off', 'window'])
})

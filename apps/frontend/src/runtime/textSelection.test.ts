import { describe, expect, it } from 'vitest'
import { dropsSelection } from './textSelection'

const press = { button: 0, shiftKey: false }

describe('dropping the text selection', () => {
  it('clears it when the press lands outside selectable text', () => {
    expect(dropsSelection(press, 'none', false)).toBe(true)
  })

  it('leaves selectable text to the browser', () => {
    expect(dropsSelection(press, 'text', false)).toBe(false)
    expect(dropsSelection(press, 'all', false)).toBe(false)
  })

  it('keeps it for the context menu, an extended selection and a field being edited', () => {
    expect(dropsSelection({ button: 2, shiftKey: false }, 'none', false)).toBe(false)
    expect(dropsSelection({ button: 0, shiftKey: true }, 'none', false)).toBe(false)
    expect(dropsSelection(press, 'none', true)).toBe(false)
  })
})

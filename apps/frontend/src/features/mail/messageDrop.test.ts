import { describe, expect, it } from 'vitest'
import type { MailFolder, MailFolderKind } from '@/features/shell/workspace'
import { acceptsMessages } from './messageDrop'

/**
 * Build a sidebar folder of the given kind.
 */
const folder = (kind: MailFolderKind, id: string = kind): MailFolder => ({ id, kind, name: id, address: null, view: null, manual: null })

describe('dropping messages on a folder', () => {
  it('accepts only the places that hold mail', () => {
    const kinds: MailFolderKind[] = ['inbox', 'trash', 'folder', 'address', 'smart', 'persona']
    expect(kinds.filter((kind) => acceptsMessages(folder(kind), undefined, false))).toEqual(['inbox', 'trash', 'folder'])
  })

  it('refuses the place the messages are already in', () => {
    expect(acceptsMessages(folder('inbox'), null, false)).toBe(false)
    expect(acceptsMessages(folder('folder', 'a'), 'a', false)).toBe(false)
    expect(acceptsMessages(folder('folder', 'b'), 'a', false)).toBe(true)
    expect(acceptsMessages(folder('trash'), undefined, true)).toBe(false)
    expect(acceptsMessages(folder('inbox'), undefined, true)).toBe(true)
  })
})

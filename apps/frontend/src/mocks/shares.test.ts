import { describe, expect, it } from 'vitest'
import type { MessageDetail, SessionUser } from '@/api/contracts'
import { createMockShares } from './shares'

const user: SessionUser = { id: 'owner', name: 'Owner', email: 'owner@example.test', role: 'owner' }
const message = { id: 'message', subject: 'Order', from: ['shop@example.test'], text: 'Thanks', attachments: [] } as unknown as MessageDetail

describe('mock shares', () => {
  it('keep one link per message, open it after deletion and forget it once revoked', async () => {
    let deleted = false
    const shares = createMockShares(() => user, (id) => id === message.id ? message : undefined, () => deleted)
    const share = await shares.create('message')
    expect((await shares.create('message')).token).toBe(share.token)
    deleted = true
    expect((await shares.list())[0]).toMatchObject({ subject: 'Order', deletedFromMailbox: true })
    expect((await shares.open(share.token)).subject).toBe('Order')
    await expect(shares.create('message')).rejects.toMatchObject({ status: 404 })
    await shares.revoke(share.id)
    await expect(shares.open(share.token)).rejects.toMatchObject({ status: 404 })
  })
})

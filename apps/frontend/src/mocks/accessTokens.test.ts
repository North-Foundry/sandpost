import { describe, expect, it } from 'vitest'
import type { SessionUser } from '@/api/contracts'
import { createMockAccessTokens } from './accessTokens'

const member: SessionUser = { id: 'member', name: 'Member', email: 'member@example.test', role: 'member' }
const viewer: SessionUser = { id: 'viewer', name: 'Viewer', email: 'viewer@example.test', role: 'viewer' }

describe('mock access tokens', () => {
  it('keeps tokens private to their owner and returns the secret once', async () => {
    let active: SessionUser | null = member
    const client = createMockAccessTokens(() => active)
    const issued = await client.create({ name: ' Agent ', permission: 'organize', expiresInDays: 30 })
    expect(issued.accessToken).toMatchObject({ name: 'Agent', permission: 'organize' })
    expect(issued.accessToken.expiresAt! - issued.accessToken.createdAt).toBe(30 * 86_400_000)
    expect(JSON.stringify(await client.list())).not.toContain(issued.secret)
    active = viewer
    expect(await client.list()).toEqual([])
    await expect(client.delete(issued.accessToken.id)).rejects.toThrow('item not found')
    await expect(client.create({ name: 'Agent', permission: 'organize', expiresInDays: null })).rejects.toThrow('forbidden')
    active = member
    await client.delete(issued.accessToken.id)
    expect(await client.list()).toEqual([])
    active = null
    await expect(client.list()).rejects.toThrow('authentication_required')
  })
})

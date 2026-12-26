import type { AccessToken, SandpostAccessTokenClient, SessionUser } from '@/api/contracts'
import { mockPassword } from './admin'

/**
 * The application's per-user bound.
 */
const MAXIMUM_TOKENS_PER_USER = 25

/**
 * Raise an error with the same `detail` property the HTTP client attaches to API failures.
 */
function fail(detail: string): never {
  throw Object.assign(new Error(detail), { detail })
}

/**
 * Build access tokens kept in memory, private to the active user like the server's.
 */
export function createMockAccessTokens(activeUser: () => SessionUser | null): SandpostAccessTokenClient {
  const tokens: (AccessToken & { ownerId: string })[] = []
  let nextIdentifier = 1

  /**
   * Return the signed-in user's identifier.
   */
  function owner(): SessionUser {
    return activeUser() ?? fail('authentication_required')
  }

  return {
    /**
     * Describe an endpoint on the page's own origin, which the mock does not actually serve.
     */
    server: async () => ({ enabled: true, url: `${globalThis.location?.origin ?? 'http://127.0.0.1:8025'}/mcp` }),

    /**
     * List the user's tokens, newest first.
     */
    async list() {
      const { id } = owner()
      return tokens.filter((token) => token.ownerId === id).map(({ ownerId: _ownerId, ...token }) => token).reverse()
    },

    /**
     * Create a token with a generated secret.
     */
    async create(input) {
      const user = owner()
      const name = input.name.trim()
      if (!name || Array.from(name).length > 100) fail('name must contain 1 to 100 printable characters')
      if (user.role === 'viewer' && input.permission === 'organize') fail('forbidden')
      if (tokens.filter((token) => token.ownerId === user.id).length >= MAXIMUM_TOKENS_PER_USER) {
        fail(`a user can have at most ${MAXIMUM_TOKENS_PER_USER} access tokens`)
      }
      const createdAt = Date.now()
      const accessToken: AccessToken = {
        id: `access-token-${nextIdentifier++}`,
        name,
        permission: input.permission,
        createdAt,
        expiresAt: input.expiresInDays === null ? null : createdAt + input.expiresInDays * 86_400_000,
        lastUsedAt: null,
      }
      tokens.push({ ...accessToken, ownerId: user.id })
      return { accessToken, secret: `SANDPOST-${mockPassword()}` }
    },

    /**
     * Delete one of the user's tokens.
     */
    async delete(id) {
      const user = owner()
      const index = tokens.findIndex((token) => token.id === id && token.ownerId === user.id)
      if (index < 0) fail('item not found')
      tokens.splice(index, 1)
    },
  }
}

import type { AccessToken, AccessTokenInput, IssuedAccessToken } from './contracts'
import type { WireAccessToken, WireAccessTokenInput, WireIssuedAccessToken } from './wire'

/**
 * Turn optional Unix seconds into milliseconds.
 */
function milliseconds(seconds: number | null): number | null {
  return seconds === null ? null : seconds * 1000
}

/**
 * Convert a Rust access token.
 */
export function normalizeAccessToken(representation: WireAccessToken): AccessToken {
  return {
    id: representation.id,
    name: representation.name,
    permission: representation.permission,
    createdAt: representation.created_at * 1000,
    expiresAt: milliseconds(representation.expires_at),
    lastUsedAt: milliseconds(representation.last_used_at),
  }
}

/**
 * Convert a created token, passing its secret through untouched.
 */
export function normalizeIssuedAccessToken(representation: WireIssuedAccessToken): IssuedAccessToken {
  return { accessToken: normalizeAccessToken(representation.access_token), secret: representation.secret }
}

/**
 * Encode a new token.
 */
export function accessTokenWire(input: AccessTokenInput): WireAccessTokenInput {
  return { name: input.name, permission: input.permission, expires_in_days: input.expiresInDays }
}

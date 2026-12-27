import type { DecodedTokenPayload } from '../types/api'

/**
 * Decodes a JWT token without requiring external heavy libraries.
 * Safely parses Base64URL encoded payload.
 */
export function decodeJwt(token: string): DecodedTokenPayload | null {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) {
      return null
    }

    // Base64URL to Base64
    const base64Url = parts[1]
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
    
    // Decode UTF-8 string
    const jsonPayload = decodeURIComponent(
      atob(padded)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    )

    return JSON.parse(jsonPayload) as DecodedTokenPayload
  } catch (error) {
    console.error('Failed to decode JWT token:', error)
    return null
  }
}

/**
 * Checks if a JWT token is expired, with an optional safety margin in seconds.
 */
export function isTokenExpired(token: string, bufferSeconds = 30): boolean {
  const decoded = decodeJwt(token)
  if (!decoded || !decoded.exp) {
    return true
  }

  const currentEpochSeconds = Math.floor(Date.now() / 1000)
  return decoded.exp <= currentEpochSeconds + bufferSeconds
}

/**
 * Extracts the user UUID from the token subject.
 */
export function extractUserIdFromToken(token: string): string | null {
  const decoded = decodeJwt(token)
  return decoded?.sub || null
}

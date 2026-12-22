import { createVerify } from 'node:crypto'

// Verifies a Firebase Auth ID token (RS256 JWT) on the game server without any service-account secret:
// only Google's public certificates are needed. Mirrors Firebase's documented checks.
export type Certs = Record<string, string> // kid -> PEM certificate
export type Verified = { uid: string; claims: Record<string, unknown> }
const b64 = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64')

export function verifyIdToken(token: string, projectId: string, certs: Certs, nowSeconds = Math.floor(Date.now() / 1000)): Verified {
  const parts = token.split('.')
  if (parts.length !== 3 || token.length > 4096) throw Error('malformed token')
  const header = JSON.parse(b64(parts[0]).toString()), claims = JSON.parse(b64(parts[1]).toString())
  if (header.alg !== 'RS256') throw Error('bad algorithm')
  const pem = typeof header.kid === 'string' ? certs[header.kid] : undefined
  if (!pem) throw Error('unknown key id')
  const ok = createVerify('RSA-SHA256').update(parts[0] + '.' + parts[1]).verify(pem, b64(parts[2]))
  if (!ok) throw Error('bad signature')
  if (claims.aud !== projectId) throw Error('wrong audience')
  if (claims.iss !== 'https://securetoken.google.com/' + projectId) throw Error('wrong issuer')
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128) throw Error('missing subject')
  if (!(claims.exp > nowSeconds)) throw Error('expired')
  if (!(claims.iat <= nowSeconds + 60)) throw Error('issued in the future')
  if (!(claims.auth_time <= nowSeconds + 60)) throw Error('auth time in the future')
  return { uid: claims.sub, claims }
}

let cache: { at: number; certs: Certs } | null = null
// Public certs rotate; cache for an hour. Network only on first use, never per request.
export async function googleCerts(fetcher: typeof fetch = fetch): Promise<Certs> {
  if (cache && Date.now() - cache.at < 3600_000) return cache.certs
  const res = await fetcher('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com')
  if (!res.ok) throw Error('cert fetch failed')
  cache = { at: Date.now(), certs: await res.json() as Certs }
  return cache.certs
}

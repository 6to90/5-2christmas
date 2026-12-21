import assert from 'node:assert/strict'
import { generateKeyPairSync, createSign, X509Certificate } from 'node:crypto'
import { test } from 'node:test'
import { verifyIdToken } from '../src/firebase-auth.ts'

// A self-signed cert stands in for Google's; the code path (signature, claims) is identical.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const dir = mkdtempSync(join(tmpdir(), 'fbauth-'))
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem'), '-subj', '/CN=test', '-days', '2'], { stdio: 'ignore' })
const key = readFileSync(join(dir, 'k.pem'), 'utf8'), cert = readFileSync(join(dir, 'c.pem'), 'utf8')
const enc = o => Buffer.from(JSON.stringify(o)).toString('base64url')
const make = (claims, kid = 'k1', alg = 'RS256', signKey = key) => {
  const head = enc({ alg, kid }), body = enc(claims)
  return head + '.' + body + '.' + createSign('RSA-SHA256').update(head + '.' + body).sign(signKey).toString('base64url')
}
const P = 'christmas-multiverse-2026', now = 1_800_000_000
const good = { aud: P, iss: 'https://securetoken.google.com/' + P, sub: 'user-1', iat: now - 10, auth_time: now - 10, exp: now + 3000, role: 'PLAYER' }
test('accepts a valid token and rejects forged, expired, wrong-project and malformed tokens', () => {
  const certs = { k1: cert }
  assert.equal(verifyIdToken(make(good), P, certs, now).uid, 'user-1')
  assert.throws(() => verifyIdToken(make({ ...good, exp: now - 1 }), P, certs, now), /expired/)
  assert.throws(() => verifyIdToken(make({ ...good, aud: 'other' }), P, certs, now), /audience/)
  assert.throws(() => verifyIdToken(make({ ...good, iss: 'https://evil' }), P, certs, now), /issuer/)
  assert.throws(() => verifyIdToken(make({ ...good, sub: '' }), P, certs, now), /subject/)
  assert.throws(() => verifyIdToken(make(good, 'unknown'), P, certs, now), /key id/)
  assert.throws(() => verifyIdToken(make(good, 'k1', 'none'), P, certs, now), /algorithm/)
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' })
  assert.throws(() => verifyIdToken(make(good, 'k1', 'RS256', other), P, certs, now), /signature/)
  assert.throws(() => verifyIdToken('a.b', P, certs, now), /malformed/)
  assert.throws(() => verifyIdToken(make(good).replace(/\.[^.]*$/, '.AAAA'), P, certs, now), /signature/)
  assert.ok(new X509Certificate(cert))
})

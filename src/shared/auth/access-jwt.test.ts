import { describe, expect, test } from 'bun:test'

import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'

import { readAccessToken, verifyAccessToken } from './access-jwt'

const config = { teamDomain: 'lab-test.cloudflareaccess.com', audience: 'aud-tag' }
const { publicKey, privateKey } = await generateKeyPair('RS256')
const other = await generateKeyPair('RS256')
const keys = createLocalJWKSet({
  keys: [{ ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' }],
})

function sign(
  claims: { iss?: string; aud?: string; exp?: string | number } = {},
  key: CryptoKey = privateKey,
) {
  return new SignJWT({ email: 'owner@example.com' })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(claims.iss ?? `https://${config.teamDomain}`)
    .setAudience(claims.aud ?? config.audience)
    .setIssuedAt()
    .setExpirationTime(claims.exp ?? '1h')
    .sign(key)
}

describe('verifyAccessToken', () => {
  test('accepts a valid token', async () => {
    expect(await verifyAccessToken(await sign(), config, keys)).toBe(true)
  })
  test('rejects another audience', async () => {
    expect(await verifyAccessToken(await sign({ aud: 'other' }), config, keys)).toBe(false)
  })
  test('rejects another issuer', async () => {
    const token = await sign({ iss: 'https://evil.cloudflareaccess.com' })
    expect(await verifyAccessToken(token, config, keys)).toBe(false)
  })
  test('rejects an expired token', async () => {
    const token = await sign({ exp: Math.floor(Date.now() / 1000) - 60 })
    expect(await verifyAccessToken(token, config, keys)).toBe(false)
  })
  test('rejects a token signed by an unknown key', async () => {
    expect(await verifyAccessToken(await sign({}, other.privateKey), config, keys)).toBe(false)
  })
  test('rejects garbage', async () => {
    expect(await verifyAccessToken('not-a-jwt', config, keys)).toBe(false)
  })
})

describe('readAccessToken', () => {
  test('prefers the Access header', () => {
    const headers = new Headers({
      'cf-access-jwt-assertion': 'from-header',
      cookie: 'CF_Authorization=from-cookie',
    })
    expect(readAccessToken(headers)).toBe('from-header')
  })
  test('falls back to the CF_Authorization cookie', () => {
    const headers = new Headers({ cookie: 'theme=dark; CF_Authorization=a.b.c; x=1' })
    expect(readAccessToken(headers)).toBe('a.b.c')
  })
  test('returns null without either', () => {
    expect(readAccessToken(new Headers({ cookie: 'theme=dark' }))).toBeNull()
  })
})

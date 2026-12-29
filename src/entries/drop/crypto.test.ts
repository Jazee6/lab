import { describe, expect, test } from 'bun:test'

import {
  isSessionKey,
  newSessionKey,
  openSession,
  openSignal,
  randomId,
  routeIdFor,
  safetyCode,
  sdpFingerprint,
  sealSignal,
  sessionKeyFromInput,
} from './crypto'

describe('Session Key', () => {
  test('new keys are valid and unique', () => {
    const a = newSessionKey()
    expect(isSessionKey(a)).toBe(true)
    expect(newSessionKey()).not.toBe(a)
    expect(randomId()).toMatch(/^[A-Za-z0-9_-]{22}$/)
  })

  test('is read from a link or taken bare', () => {
    const key = newSessionKey()
    expect(sessionKeyFromInput(`https://lab.vuiki.com/zh/drop#${key}`)).toBe(key)
    expect(sessionKeyFromInput(`  ${key}\n`)).toBe(key)
    expect(sessionKeyFromInput('https://lab.vuiki.com/drop')).toBeNull()
  })

  test('derives a stable Session ID and a Route ID that hide the key', async () => {
    const key = newSessionKey()
    const a = await openSession(key)
    expect((await openSession(key)).sessionId).toBe(a.sessionId)
    expect(a.sessionId).toMatch(/^[A-Za-z0-9_-]{22}$/)
    expect(a.routeId).not.toBe(a.sessionId)
    expect(await routeIdFor(a.sessionId)).toBe(a.routeId)
    expect(key).not.toContain(a.sessionId)
  })

  test('rejects malformed keys', () => {
    expect(openSession('short')).rejects.toThrow()
  })
})

describe('signals', () => {
  test('round-trip with the sender', async () => {
    const session = await openSession(newSessionKey())
    const data = { kind: 'description', sdp: 'v=0' }
    const sealed = await sealSignal(session, 'peer-a', data)
    expect(await openSignal(session, sealed)).toEqual({ from: 'peer-a', data })
    expect((await sealSignal(session, 'peer-a', data)).iv).not.toBe(sealed.iv)
  })

  test('another Session cannot open or forge them', async () => {
    const sealed = await sealSignal(await openSession(newSessionKey()), 'peer-a', 'x')
    expect(await openSignal(await openSession(newSessionKey()), sealed)).toBeNull()
  })

  test('tampering is detected', async () => {
    const session = await openSession(newSessionKey())
    const sealed = await sealSignal(session, 'peer-a', 'x')
    const flipped = sealed.ct[0] === 'A' ? 'B' : 'A'
    expect(await openSignal(session, { ...sealed, ct: flipped + sealed.ct.slice(1) })).toBeNull()
  })
})

describe('Safety Code', () => {
  const fa = 'sha-256 ab:cd:ef'
  const fb = 'sha-256 01:23:45'
  test('is six digits and the same on both Peers', async () => {
    const code = await safetyCode(fa, fb)
    expect(code).toMatch(/^\d{6}$/)
    expect(await safetyCode(fb, fa)).toBe(code)
  })
  test('changes when either certificate does', async () => {
    expect(await safetyCode(fa, 'sha-256 01:23:46')).not.toBe(await safetyCode(fa, fb))
  })
  test('reads the fingerprint from an SDP', () => {
    const sdp =
      'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\na=fingerprint:sha-256 AB:CD:EF\r\na=setup:actpass\r\n'
    expect(sdpFingerprint(sdp)).toBe('sha-256 ab:cd:ef')
    expect(sdpFingerprint('v=0\r\n')).toBeNull()
  })
})

/**
 * Session keys and signaling encryption (ADR-0008). The Session Key lives only in the URL
 * fragment; from it a Peer derives the Session ID it shows the server and the AES-GCM key that
 * seals every signaling message, so the server can neither read nor rewrite SDP.
 */

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const KEY_BYTES = 32
const ID_BITS = 128
const IV_BYTES = 12

const SESSION_KEY_RE = /^[A-Za-z0-9_-]{43}$/
export const SESSION_ID_RE = /^[A-Za-z0-9_-]{22}$/

export function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null
  const padded = text.replaceAll('-', '+').replaceAll('_', '/') + '==='.slice((text.length + 3) % 4)
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
}

export const isSessionKey = (text: string) => SESSION_KEY_RE.test(text)

export const newSessionKey = () => toBase64Url(crypto.getRandomValues(new Uint8Array(KEY_BYTES)))

/** A random 128-bit id, e.g. for a Peer. */
export const randomId = () => toBase64Url(crypto.getRandomValues(new Uint8Array(ID_BITS / 8)))

/** Accepts a whole session link or a bare Session Key; returns the key or null. */
export function sessionKeyFromInput(input: string): string | null {
  const text = input.trim()
  const hash = text.lastIndexOf('#')
  const candidate = hash === -1 ? text : text.slice(hash + 1)
  return isSessionKey(candidate) ? candidate : null
}

/** The DTLS fingerprint an SDP commits to, e.g. "sha-256 ab:cd:…", or null. */
export function sdpFingerprint(sdp: string): string | null {
  const match = /^a=fingerprint:(\S+ [0-9A-Fa-f:]+)\s*$/m.exec(sdp)
  return match?.[1] ? match[1].toLowerCase() : null
}

/**
 * The Safety Code of a Connection: six digits from both DTLS fingerprints, in either order.
 * Both Peers see the same code only if each holds the certificate the other one negotiated with.
 */
export async function safetyCode(a: string, b: string): Promise<string> {
  const [x, y] = [a, b].toSorted()
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', encoder.encode(`lab/drop/safety-code\n${x}\n${y}`)),
  )
  const n = new DataView(digest.buffer).getUint32(0)
  return String(n % 1_000_000).padStart(6, '0')
}

/** Locates the Session's Durable Object; the only value in the socket URL, so it may be logged. */
export async function routeIdFor(sessionId: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`lab/drop/route:${sessionId}`),
  )
  return toBase64Url(new Uint8Array(digest, 0, ID_BITS / 8))
}

export type SessionCrypto = { sessionId: string; routeId: string; key: CryptoKey }

const hkdf = (info: string): HkdfParams => ({
  name: 'HKDF',
  hash: 'SHA-256',
  salt: new Uint8Array(),
  info: encoder.encode(info),
})

export async function openSession(sessionKey: string): Promise<SessionCrypto> {
  const raw = isSessionKey(sessionKey) ? fromBase64Url(sessionKey) : null
  if (!raw) throw new Error('invalid session key')
  const ikm = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveBits', 'deriveKey'])
  const id = await crypto.subtle.deriveBits(hkdf('lab/drop/session-id'), ikm, ID_BITS)
  const key = await crypto.subtle.deriveKey(
    hkdf('lab/drop/signal-key'),
    ikm,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
  const sessionId = toBase64Url(new Uint8Array(id))
  return { sessionId, routeId: await routeIdFor(sessionId), key }
}

export type Sealed = { iv: string; ct: string }

/** A decrypted signaling message and the Peer that sealed it. */
export type Opened<T> = { from: string; data: T }

/** The Session ID is bound as additional data, so a message can't be replayed into another Session. */
const gcm = (session: SessionCrypto, iv: Uint8Array<ArrayBuffer>): AesGcmParams => ({
  name: 'AES-GCM',
  iv,
  additionalData: encoder.encode(session.sessionId),
})

export async function sealSignal(
  session: SessionCrypto,
  from: string,
  data: unknown,
): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const plain = encoder.encode(JSON.stringify({ from, data }))
  const ct = await crypto.subtle.encrypt(gcm(session, iv), session.key, plain)
  return { iv: toBase64Url(iv), ct: toBase64Url(new Uint8Array(ct)) }
}

/** The message, or null when it wasn't sealed with this Session's key. */
export async function openSignal<T = unknown>(
  session: SessionCrypto,
  sealed: Sealed,
): Promise<Opened<T> | null> {
  const iv = fromBase64Url(sealed.iv)
  const ct = fromBase64Url(sealed.ct)
  if (!iv || !ct) return null
  try {
    const plain = await crypto.subtle.decrypt(gcm(session, iv), session.key, ct)
    const value = JSON.parse(decoder.decode(plain)) as { from?: unknown; data?: unknown }
    if (typeof value.from !== 'string') return null
    return { from: value.from, data: value.data as T }
  } catch {
    return null
  }
}

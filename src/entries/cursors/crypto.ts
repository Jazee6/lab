/**
 * End-to-end encryption for a Canvas (ADR-0009). The Canvas Key lives only in the URL fragment;
 * from it the client derives the Canvas ID that names the broadcast namespace on the relay and
 * the AES-GCM key the relay never sees.
 */

const encoder = new TextEncoder()

const KEY_BYTES = 32
const ID_BITS = 128
const IV_BYTES = 12

const CANVAS_KEY_RE = /^[A-Za-z0-9_-]{43}$/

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

export const isCanvasKey = (text: string) => CANVAS_KEY_RE.test(text)

export const newCanvasKey = () => toBase64Url(crypto.getRandomValues(new Uint8Array(KEY_BYTES)))

/** Accepts a whole canvas link or a bare Canvas Key; returns the key or null. */
export function canvasKeyFromInput(input: string): string | null {
  const text = input.trim()
  const hash = text.lastIndexOf('#')
  const candidate = hash === -1 ? text : text.slice(hash + 1)
  return isCanvasKey(candidate) ? candidate : null
}

export type CanvasCrypto = { canvasId: string; key: CryptoKey }

const hkdf = (info: string): HkdfParams => ({
  name: 'HKDF',
  hash: 'SHA-256',
  salt: new Uint8Array(),
  info: encoder.encode(info),
})

export async function openCanvas(canvasKey: string): Promise<CanvasCrypto> {
  const raw = isCanvasKey(canvasKey) ? fromBase64Url(canvasKey) : null
  if (!raw) throw new Error('invalid canvas key')
  const ikm = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveBits', 'deriveKey'])
  const id = await crypto.subtle.deriveBits(hkdf('lab/cursors/canvas-id'), ikm, ID_BITS)
  const key = await crypto.subtle.deriveKey(
    hkdf('lab/cursors/frame-key'),
    ikm,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
  return { canvasId: toBase64Url(new Uint8Array(id)), key }
}

/**
 * A frame is the IV followed by the ciphertext. The broadcast path is bound as additional data,
 * so the relay can't move one Participant's frames into another's broadcast or another Canvas.
 */
const gcm = (path: string, iv: Uint8Array<ArrayBuffer>): AesGcmParams => ({
  name: 'AES-GCM',
  iv,
  additionalData: encoder.encode(path),
})

export async function sealFrame(
  canvas: CanvasCrypto,
  path: string,
  plaintext: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array<ArrayBuffer>> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const ct = new Uint8Array(await crypto.subtle.encrypt(gcm(path, iv), canvas.key, plaintext))
  const frame = new Uint8Array(IV_BYTES + ct.length)
  frame.set(iv)
  frame.set(ct, IV_BYTES)
  return frame
}

/** Plaintext, or null when the frame wasn't sealed for this path with this Canvas's key. */
export async function openFrame(
  canvas: CanvasCrypto,
  path: string,
  frame: Uint8Array,
): Promise<Uint8Array | null> {
  if (frame.length <= IV_BYTES) return null
  try {
    const iv = new Uint8Array(frame.slice(0, IV_BYTES))
    const ct = new Uint8Array(frame.slice(IV_BYTES))
    return new Uint8Array(await crypto.subtle.decrypt(gcm(path, iv), canvas.key, ct))
  } catch {
    return null
  }
}

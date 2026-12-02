/**
 * End-to-end encryption for a Board (ADR-0007). The Board Key lives only in the URL fragment;
 * from it the client derives the Board ID it shows the server and the AES-GCM key it never does.
 */

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const KEY_BYTES = 32
const ID_BITS = 128
const IV_BYTES = 12
/** AES-GCM appends a 16-byte authentication tag to every ciphertext. */
const TAG_BYTES = 16

const BOARD_KEY_RE = /^[A-Za-z0-9_-]{43}$/
export const BOARD_ID_RE = /^[A-Za-z0-9_-]{22}$/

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

export const isBoardKey = (text: string) => BOARD_KEY_RE.test(text)

export const newBoardKey = () => toBase64Url(crypto.getRandomValues(new Uint8Array(KEY_BYTES)))

/** Accepts a whole board link or a bare Board Key; returns the key or null. */
export function boardKeyFromInput(input: string): string | null {
  const text = input.trim()
  const hash = text.lastIndexOf('#')
  const candidate = hash === -1 ? text : text.slice(hash + 1)
  return isBoardKey(candidate) ? candidate : null
}

/**
 * The Route ID locates a Board's Durable Object and is the only value in the socket URL, so it
 * may end up in logs. It can't be reversed into the Board ID, which a device must present before
 * it may read or write.
 */
export async function routeIdFor(boardId: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    encoder.encode(`lab/clipboard/route:${boardId}`),
  )
  return toBase64Url(new Uint8Array(digest, 0, ID_BITS / 8))
}

export type BoardCrypto = { boardId: string; routeId: string; key: CryptoKey }

const hkdf = (info: string): HkdfParams => ({
  name: 'HKDF',
  hash: 'SHA-256',
  salt: new Uint8Array(),
  info: encoder.encode(info),
})

export async function openBoard(boardKey: string): Promise<BoardCrypto> {
  const raw = isBoardKey(boardKey) ? fromBase64Url(boardKey) : null
  if (!raw) throw new Error('invalid board key')
  const ikm = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveBits', 'deriveKey'])
  const id = await crypto.subtle.deriveBits(hkdf('lab/clipboard/board-id'), ikm, ID_BITS)
  const key = await crypto.subtle.deriveKey(
    hkdf('lab/clipboard/clip-key'),
    ikm,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
  const boardId = toBase64Url(new Uint8Array(id))
  return { boardId, routeId: await routeIdFor(boardId), key }
}

export type Sealed = { iv: string; ct: string }

/** The Board ID is bound as additional data, so a clip can't be replayed into another Board. */
const gcm = (board: BoardCrypto, iv: Uint8Array<ArrayBuffer>): AesGcmParams => ({
  name: 'AES-GCM',
  iv,
  additionalData: encoder.encode(board.boardId),
})

export async function sealClip(board: BoardCrypto, text: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const ct = await crypto.subtle.encrypt(gcm(board, iv), board.key, encoder.encode(text))
  return { iv: toBase64Url(iv), ct: toBase64Url(new Uint8Array(ct)) }
}

/** Plaintext, or null when the clip can't be decrypted with this Board's key. */
export async function openClip(board: BoardCrypto, sealed: Sealed): Promise<string | null> {
  const iv = fromBase64Url(sealed.iv)
  const ct = fromBase64Url(sealed.ct)
  if (!iv || !ct) return null
  try {
    return decoder.decode(await crypto.subtle.decrypt(gcm(board, iv), board.key, ct))
  } catch {
    return null
  }
}

/** Size of the ciphertext a text would produce; the size limit applies to this. */
export const cipherBytes = (text: string) => encoder.encode(text).length + TAG_BYTES

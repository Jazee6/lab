import { describe, expect, test } from 'bun:test'

import {
  boardKeyFromInput,
  cipherBytes,
  fromBase64Url,
  isBoardKey,
  newBoardKey,
  openBoard,
  openClip,
  routeIdFor,
  sealClip,
  toBase64Url,
} from './crypto'

describe('base64url', () => {
  test('round-trips every length', () => {
    for (let n = 0; n < 40; n++) {
      const bytes = crypto.getRandomValues(new Uint8Array(n))
      expect(fromBase64Url(toBase64Url(bytes))).toEqual(bytes)
    }
  })

  test('rejects text outside the alphabet', () => {
    expect(fromBase64Url('a+b/')).toBeNull()
    expect(fromBase64Url('abcde')).toBeNull()
  })
})

describe('Board Key', () => {
  test('new keys are valid and unique', () => {
    const a = newBoardKey()
    expect(isBoardKey(a)).toBe(true)
    expect(newBoardKey()).not.toBe(a)
  })

  test('is read from a link or taken bare', () => {
    const key = newBoardKey()
    expect(boardKeyFromInput(`https://lab.vuiki.com/zh/clipboard#${key}`)).toBe(key)
    expect(boardKeyFromInput(`  ${key}\n`)).toBe(key)
    expect(boardKeyFromInput('https://lab.vuiki.com/clipboard')).toBeNull()
    expect(boardKeyFromInput(`#${key}x`)).toBeNull()
  })

  test('derives a stable Board ID that does not reveal the key', async () => {
    const key = newBoardKey()
    const a = await openBoard(key)
    const b = await openBoard(key)
    expect(a.boardId).toBe(b.boardId)
    expect(a.boardId).toMatch(/^[A-Za-z0-9_-]{22}$/)
    expect(key).not.toContain(a.boardId)
    expect((await openBoard(newBoardKey())).boardId).not.toBe(a.boardId)
  })

  test('derives a Route ID that differs from the Board ID', async () => {
    const board = await openBoard(newBoardKey())
    expect(board.routeId).toMatch(/^[A-Za-z0-9_-]{22}$/)
    expect(board.routeId).not.toBe(board.boardId)
    expect(await routeIdFor(board.boardId)).toBe(board.routeId)
  })

  test('rejects malformed keys', async () => {
    expect(openBoard('short')).rejects.toThrow()
  })
})

describe('clips', () => {
  test('seal and open round-trip, with fresh IVs', async () => {
    const board = await openBoard(newBoardKey())
    const text = 'héllo 世界 👋\nline two'
    const a = await sealClip(board, text)
    const b = await sealClip(board, text)
    expect(a.iv).not.toBe(b.iv)
    expect(await openClip(board, a)).toBe(text)
    expect(fromBase64Url(a.ct)?.length).toBe(cipherBytes(text))
  })

  test('another Board cannot open them', async () => {
    const sealed = await sealClip(await openBoard(newBoardKey()), 'secret')
    expect(await openClip(await openBoard(newBoardKey()), sealed)).toBeNull()
  })

  test('tampered ciphertext is rejected', async () => {
    const board = await openBoard(newBoardKey())
    const sealed = await sealClip(board, 'secret')
    const flipped = sealed.ct[0] === 'A' ? 'B' : 'A'
    expect(await openClip(board, { ...sealed, ct: flipped + sealed.ct.slice(1) })).toBeNull()
    expect(await openClip(board, { ...sealed, iv: '!!' })).toBeNull()
  })
})

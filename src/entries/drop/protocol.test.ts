import { describe, expect, test } from 'bun:test'

import { parseClientMessage, usableIceServers } from './protocol'

const id = 'A'.repeat(22)

describe('client messages', () => {
  test('accepts well-formed messages', () => {
    const hello = { type: 'hello', sessionId: id, peerId: id } as const
    expect(parseClientMessage(JSON.stringify(hello))).toEqual(hello)
    const signal = { type: 'signal', iv: 'B'.repeat(16), ct: 'abc_-' } as const
    expect(parseClientMessage(JSON.stringify(signal))).toEqual(signal)
    expect(parseClientMessage('{"type":"restart"}')).toEqual({ type: 'restart' })
  })

  test('rejects everything else', () => {
    expect(parseClientMessage('not json')).toBeNull()
    expect(parseClientMessage(new ArrayBuffer(4))).toBeNull()
    expect(
      parseClientMessage(JSON.stringify({ type: 'hello', sessionId: 'x', peerId: id })),
    ).toBeNull()
    expect(
      parseClientMessage(JSON.stringify({ type: 'signal', iv: 'B'.repeat(16), ct: 'a+b' })),
    ).toBeNull()
    expect(
      parseClientMessage(
        JSON.stringify({ type: 'signal', iv: 'B'.repeat(16), ct: 'a'.repeat(70_000) }),
      ),
    ).toBeNull()
  })
})

test('ICE servers drop port 53, which browsers block', () => {
  expect(
    usableIceServers([
      { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:53'] },
      { urls: 'turn:turn.cloudflare.com:53?transport=udp', username: 'u', credential: 'c' },
    ]),
  ).toEqual([{ urls: ['stun:stun.cloudflare.com:3478'] }])
})

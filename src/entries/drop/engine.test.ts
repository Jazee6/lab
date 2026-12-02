import { describe, expect, test } from 'bun:test'

import { type Channel, type Sink, TransferEngine } from './engine'
import type { Selection } from './paths'

/** Two engines joined by an in-memory channel that can be cut like a dropped Connection. */
function link(a: TransferEngine, b: TransferEngine, chunkSize = 7) {
  let alive = true
  const end = (to: TransferEngine): Channel => ({
    send: (data) => {
      const copy = typeof data === 'string' ? data : data.slice(0)
      setTimeout(() => alive && to.receive(copy), 0)
    },
    bufferedAmount: 0,
    drained: () => Promise.resolve(),
    chunkSize,
  })
  a.attach(end(b))
  b.attach(end(a))
  return () => {
    alive = false
    a.detach()
    b.detach()
  }
}

const noop = () => {}

function memory() {
  const files: number[][] = []
  const ended: number[] = []
  let aborted = false
  let onWrite: () => void = noop
  const sink: Sink = {
    write: async (index, data) => {
      files[index] = [...(files[index] ?? []), ...data]
      onWrite()
    },
    endFile: async (index) => {
      ended.push(index)
      files[index] ??= []
    },
    finish: async () => null,
    abort: async () => {
      aborted = true
    },
  }
  return {
    sink,
    files,
    ended,
    aborted: () => aborted,
    onWrite: (fn: () => void) => (onWrite = fn),
  }
}

async function until(check: () => boolean) {
  for (let i = 0; i < 2000; i++) {
    if (check()) return
    await new Promise((r) => setTimeout(r, 1))
  }
  throw new Error('timed out')
}

const bytes = (n: number, seed = 0) => Uint8Array.from({ length: n }, (_, i) => (i + seed) % 251)

const single = (data: Uint8Array<ArrayBuffer>, name = 'a.bin'): Selection => ({
  kind: 'file',
  name,
  files: [{ file: new File([data], name), path: name }],
})

function pair() {
  const a = new TransferEngine('page-a', () => {})
  const b = new TransferEngine('page-b', () => {})
  const cut = link(a, b)
  return { a, b, cut }
}

const statusOf = (e: TransferEngine, id: string) => e.transfers.find((t) => t.id === id)?.status

describe('transfers', () => {
  test('a file arrives whole once accepted', async () => {
    const { a, b } = pair()
    await until(() => a.linked && b.linked)
    const data = bytes(100)
    expect(a.offer(single(data))).toBe(true)
    await until(() => b.transfers.length === 1)
    const id = b.transfers[0]?.id ?? ''
    expect(b.transfers[0]).toMatchObject({ direction: 'in', status: 'offered', size: 100 })
    const m = memory()
    await b.accept(id, m.sink)
    await until(() => statusOf(a, id) === 'done')
    expect(statusOf(b, id)).toBe('done')
    expect(m.files[0]).toEqual([...data])
  })

  test('folders keep empty files and their order', async () => {
    const { a, b } = pair()
    await until(() => a.linked && b.linked)
    a.offer({
      kind: 'folder',
      name: 'docs',
      files: [
        { file: new File([bytes(10)], 'x'), path: 'x.txt' },
        { file: new File([], 'empty'), path: 'sub/empty.txt' },
        { file: new File([bytes(20, 5)], 'y'), path: 'sub/y.txt' },
      ],
    })
    await until(() => b.transfers.length === 1)
    const id = b.transfers[0]?.id ?? ''
    const m = memory()
    await b.accept(id, m.sink)
    await until(() => statusOf(a, id) === 'done')
    expect(m.ended).toEqual([0, 1, 2])
    expect(m.files).toEqual([[...bytes(10)], [], [...bytes(20, 5)]])
  })

  test('an empty file completes without any bytes', async () => {
    const { a, b } = pair()
    await until(() => a.linked && b.linked)
    a.offer(single(new Uint8Array()))
    await until(() => b.transfers.length === 1)
    const id = b.transfers[0]?.id ?? ''
    const m = memory()
    await b.accept(id, m.sink)
    await until(() => statusOf(a, id) === 'done')
    expect(m.files).toEqual([[]])
  })

  test('offers can be rejected and running Transfers canceled', async () => {
    const { a, b } = pair()
    await until(() => a.linked && b.linked)
    a.offer(single(bytes(5), 'one'))
    a.offer(single(bytes(5_000), 'two'))
    await until(() => b.transfers.length === 2)
    const [two, one] = b.transfers
    b.reject(one?.id ?? '')
    await until(() => statusOf(a, one?.id ?? '') === 'rejected')
    const m = memory()
    m.onWrite(() => b.cancel(two?.id ?? ''))
    await b.accept(two?.id ?? '', m.sink)
    await until(() => statusOf(a, two?.id ?? '') === 'canceled')
    expect(statusOf(b, two?.id ?? '')).toBe('canceled')
    expect(m.aborted()).toBe(true)
    expect(m.files[0]?.length).toBeLessThan(5_000)
  })

  test('not connected: nothing can be offered', () => {
    const a = new TransferEngine('page-a', () => {})
    expect(a.offer(single(bytes(1)))).toBe(false)
  })
})

describe('resuming', () => {
  test('a dropped Connection pauses and the next one resumes where the receiver was', async () => {
    const { a, b, cut } = pair()
    await until(() => a.linked && b.linked)
    const data = bytes(5_000)
    a.offer(single(data))
    await until(() => b.transfers.length === 1)
    const id = b.transfers[0]?.id ?? ''
    const m = memory()
    let writes = 0
    m.onWrite(() => {
      if (++writes === 50) cut()
    })
    await b.accept(id, m.sink)
    await until(() => statusOf(b, id) === 'paused' && statusOf(a, id) === 'paused')
    const before = m.files[0]?.length ?? 0
    expect(before).toBeGreaterThan(0)
    expect(before).toBeLessThan(data.length)

    link(a, b)
    await until(() => statusOf(a, id) === 'done')
    expect(statusOf(b, id)).toBe('done')
    expect(m.files[0]).toEqual([...data])
  })

  test('a cancel made while disconnected reaches the sender on reconnect', async () => {
    const { a, b, cut } = pair()
    await until(() => a.linked && b.linked)
    a.offer(single(bytes(5_000)))
    await until(() => b.transfers.length === 1)
    const id = b.transfers[0]?.id ?? ''
    const m = memory()
    let writes = 0
    m.onWrite(() => {
      if (++writes === 20) cut()
    })
    await b.accept(id, m.sink)
    await until(() => statusOf(a, id) === 'paused' && statusOf(b, id) === 'paused')
    b.cancel(id)
    link(a, b)
    await until(() => statusOf(a, id) === 'canceled')
    expect(statusOf(b, id)).toBe('canceled')
  })

  test('a rejection made while disconnected reaches the sender on reconnect', async () => {
    const { a, b, cut } = pair()
    await until(() => a.linked && b.linked)
    a.offer(single(bytes(10)))
    await until(() => b.transfers.length === 1)
    const id = b.transfers[0]?.id ?? ''
    cut()
    b.reject(id)
    link(a, b)
    await until(() => statusOf(a, id) === 'rejected')
  })

  test('a reloaded page on the other side fails what was open', async () => {
    const { a, b, cut } = pair()
    await until(() => a.linked && b.linked)
    a.offer(single(bytes(5_000)))
    await until(() => b.transfers.length === 1)
    const id = b.transfers[0]?.id ?? ''
    const m = memory()
    let writes = 0
    m.onWrite(() => {
      if (++writes === 20) cut()
    })
    await b.accept(id, m.sink)
    await until(() => statusOf(a, id) === 'paused')

    const reloaded = new TransferEngine('page-b-2', () => {})
    link(a, reloaded)
    await until(() => statusOf(a, id) === 'failed')
    expect(reloaded.transfers).toHaveLength(0)
  })
})

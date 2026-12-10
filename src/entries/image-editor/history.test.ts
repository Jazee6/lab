import { describe, expect, test } from 'bun:test'

import { change, redo, seal, start, undo } from './history'

describe('history', () => {
  test('undo and redo walk through the steps; a new change drops the redo steps', () => {
    let h = change(change(start(0), 1), 2)
    h = undo(h)
    expect(h.present).toBe(1)
    expect(redo(h).present).toBe(2)
    h = change(h, 5)
    expect(h.future).toEqual([])
    expect(undo(undo(h)).present).toBe(0)
    expect(undo(start(0)).present).toBe(0)
  })

  test('changes under an open key merge into one step until sealed', () => {
    let h = change(start(0), 1, 'exposure')
    h = change(h, 2, 'exposure')
    h = change(h, 3, 'exposure')
    expect(undo(h).present).toBe(0)
    h = change(seal(h), 4, 'exposure')
    expect(undo(h).present).toBe(3)
    expect(undo(change(h, 5, 'contrast')).present).toBe(4)
  })
})

import { describe, expect, test } from 'bun:test'

import { decodeQR } from 'qr/decode.js'

import {
  buildModel,
  colorIssues,
  logoBox,
  MAX_LOGO_AREA,
  MAX_LOGO_RATIO,
  type QrModel,
  toSvg,
} from './render'

/** Rasterises a model (4 px per module) into RGBA, the shape qr/decode expects. */
function rasterise(model: QrModel) {
  const px = 4
  const total = (model.count + 2 * model.margin) * px
  const data = new Uint8ClampedArray(total * total * 4).fill(255)
  model.modules.forEach((row, y) =>
    row.forEach((on, x) => {
      if (!on) return
      for (let dy = 0; dy < px; dy++)
        for (let dx = 0; dx < px; dx++) {
          const i = (((y + model.margin) * px + dy) * total + (x + model.margin) * px + dx) * 4
          data[i] = data[i + 1] = data[i + 2] = 0
        }
    }),
  )
  return { width: total, height: total, data }
}

const build = (text: string, logoRatio: number | null = null) => {
  const r = buildModel(text, { ecc: 'medium', margin: 4, logoRatio })
  if (!r.ok) throw new Error(r.error)
  return r.model
}

describe('buildModel', () => {
  test('encodes non-ASCII text as UTF-8 that decodes back', () => {
    const text = '你好, QR 🎉 https://example.com'
    expect(decodeQR(rasterise(build(text)))).toBe(text)
  })

  test('strips the library border and applies our own quiet zone', () => {
    const model = build('hi')
    expect(model.count).toBe(21)
    expect(model.modules).toHaveLength(21)
    expect(model.modules[0]?.slice(0, 7)).toEqual(Array(7).fill(true))
  })

  test('empty and oversized input are typed errors, not throws', () => {
    expect(buildModel('', { ecc: 'low', margin: 4, logoRatio: null })).toEqual({
      ok: false,
      error: 'empty',
    })
    expect(buildModel('x'.repeat(4000), { ecc: 'high', margin: 4, logoRatio: null })).toEqual({
      ok: false,
      error: 'too_long',
    })
  })
})

describe('logo', () => {
  test('forces high error correction', () => {
    expect(buildModel('hi', { ecc: 'low', margin: 4, logoRatio: 0.2 })).toMatchObject({
      ok: true,
      model: { ecc: 'high' },
    })
  })

  test('box is centered and never exceeds the area limit', () => {
    for (const count of [21, 25, 57, 177]) {
      for (const ratio of [0, 0.1, 0.3, MAX_LOGO_RATIO, 1]) {
        const box = logoBox(count, ratio)
        expect(box.size * box.size).toBeLessThanOrEqual(count * count * MAX_LOGO_AREA)
        expect(box.x * 2 + box.size).toBe(count)
        expect(Number.isInteger(box.x)).toBe(true)
      }
    }
  })

  test('clears the modules under the box and still decodes at the largest size', () => {
    const text = 'https://example.com/some/longer/path?with=query'
    const model = build(text, MAX_LOGO_RATIO)
    const box = model.logo!
    for (let y = box.y; y < box.y + box.size; y++)
      for (let x = box.x; x < box.x + box.size; x++) expect(model.modules[y]?.[x]).toBe(false)
    expect(decodeQR(rasterise(model))).toBe(text)
  })
})

describe('svg', () => {
  test('includes colours, logo and escapes attributes', () => {
    const model = build('hi', 0.2)
    const svg = toSvg(
      model,
      { ecc: 'high', margin: 4, size: 256, foreground: '#000', background: '#fff', logoRatio: 0.2 },
      'data:image/png;base64,"x',
    )
    expect(svg).toStartWith('<svg')
    expect(svg).toContain('fill="#000"')
    expect(svg).toContain('&quot;x')
    expect(svg).not.toContain('"x"')
  })
})

describe('colorIssues', () => {
  test('dark on light with good contrast passes', () => {
    expect(colorIssues('#000000', '#ffffff')).toEqual([])
    expect(colorIssues('#1e3a8a', '#fef3c7')).toEqual([])
  })

  test('flags inverted and low-contrast combinations', () => {
    expect(colorIssues('#ffffff', '#000000')).toEqual(['inverted'])
    expect(colorIssues('#999999', '#aaaaaa')).toEqual(['low_contrast'])
    expect(colorIssues('nope', '#fff')).toEqual(['invalid_color'])
  })
})

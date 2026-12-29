import { describe, expect, test } from 'bun:test'

import { ascii, concat } from './bytes'
import { isAnimated, keepFormat, outputName, sniff, uniqueNames } from './formats'

const ftyp = (major: string, ...compatible: string[]) => {
  const body = concat([ascii(major), new Uint8Array(4), ...compatible.map(ascii)])
  const size = 8 + body.length
  return concat([Uint8Array.of(0, 0, 0, size), ascii('ftyp'), body])
}

describe('sniff', () => {
  test('recognises each format by its leading bytes', () => {
    expect(sniff(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0))).toBe('jpeg')
    expect(sniff(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('png')
    expect(sniff(ascii('GIF89a'))).toBe('gif')
    expect(sniff(concat([ascii('RIFF'), new Uint8Array(4), ascii('WEBPVP8 ')]))).toBe('webp')
    expect(sniff(Uint8Array.of(0xff, 0x0a, 0, 0))).toBe('jxl')
    expect(
      sniff(Uint8Array.of(0, 0, 0, 0x0c, 0x4a, 0x58, 0x4c, 0x20, 0x0d, 0x0a, 0x87, 0x0a)),
    ).toBe('jxl')
    expect(sniff(ftyp('avif', 'mif1', 'miaf'))).toBe('avif')
    expect(sniff(ftyp('heic', 'mif1'))).toBe('heic')
  })

  test('a generic major brand is settled by the compatible ones', () => {
    expect(sniff(ftyp('mif1', 'heic'))).toBe('heic')
    expect(sniff(ftyp('mif1', 'avif'))).toBe('avif')
    expect(sniff(ftyp('isom', 'mp41'))).toBeNull()
  })

  test('anything else is unknown', () => {
    expect(sniff(ascii('<svg xmlns'))).toBeNull()
    expect(sniff(new Uint8Array())).toBeNull()
  })
})

test('formats that can’t be written fall back to JPEG and PNG', () => {
  expect(keepFormat('heic')).toBe('jpeg')
  expect(keepFormat('gif')).toBe('png')
  expect(keepFormat('webp')).toBe('webp')
})

test('output names swap the extension', () => {
  expect(outputName('IMG_0001.HEIC', 'jpeg')).toBe('IMG_0001.jpg')
  expect(outputName('photo.final.png', 'avif')).toBe('photo.final.avif')
  expect(outputName('noext', 'webp')).toBe('noext.webp')
  expect(outputName('.hidden', 'png')).toBe('.hidden.png')
})

test('zip names are made unique, ignoring case', () => {
  expect(uniqueNames(['a.jpg', 'A.jpg', 'a.jpg', 'b.png'])).toEqual([
    'a.jpg',
    'A (2).jpg',
    'a (3).jpg',
    'b.png',
  ])
})

const gif = (frames: number) => {
  const frame = concat([
    Uint8Array.of(0x21, 0xf9, 4, 0, 0, 0, 0, 0), // graphic control extension
    Uint8Array.of(0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0), // image descriptor, no local table
    Uint8Array.of(2, 2, 0x4c, 0x01, 0), // LZW data
  ])
  return concat([
    ascii('GIF89a'),
    Uint8Array.of(1, 0, 1, 0, 0x80, 0, 0), // 1×1, global table of 2 colours
    new Uint8Array(6),
    ...Array.from({ length: frames }, () => frame),
    Uint8Array.of(0x3b),
  ])
}

const webpWithFlags = (flags: number) =>
  concat([ascii('RIFF'), new Uint8Array(4), ascii('WEBPVP8X'), Uint8Array.of(10, 0, 0, 0, flags)])

describe('isAnimated', () => {
  test('counts GIF frames', () => {
    expect(isAnimated('gif', gif(1))).toBe(false)
    expect(isAnimated('gif', gif(3))).toBe(true)
  })

  test('reads the WebP animation flag', () => {
    expect(isAnimated('webp', webpWithFlags(0x02))).toBe(true)
    expect(isAnimated('webp', webpWithFlags(0x10))).toBe(false)
  })
})

import { describe, expect, test } from 'bun:test'

import { displayP3Profile } from './icc'
import { canKeepOriginal, colourPlan, workingPlan } from './plan'
import { DEFAULT_SETTINGS, encodePlan, fitWithin, parseSettings } from './settings'
import { srgbProfile } from './testing'

describe('parseSettings', () => {
  test('keeps valid values and replaces invalid ones with defaults', () => {
    expect(
      parseSettings({ format: 'avif', quality: 140, maxEdge: 1920, keepMetadata: 'yes', extra: 1 }),
    ).toEqual({ ...DEFAULT_SETTINGS, format: 'avif', maxEdge: 1920 })
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(parseSettings({ format: 'bmp', maxEdge: 4 })).toEqual(DEFAULT_SETTINGS)
  })
})

describe('encodePlan', () => {
  test('presets map to per-format qualities; PNG only gets an effort level', () => {
    expect(encodePlan({ ...DEFAULT_SETTINGS, preset: 'high' }, 'avif')).toEqual({
      format: 'avif',
      quality: 70,
      lossless: false,
    })
    expect(encodePlan({ ...DEFAULT_SETTINGS, preset: 'small' }, 'png')).toEqual({
      format: 'png',
      level: 4,
    })
  })

  test('custom uses its own quality, and lossless only where the format has it', () => {
    const custom = { ...DEFAULT_SETTINGS, preset: 'custom' as const, quality: 42, lossless: true }
    expect(encodePlan(custom, 'webp')).toEqual({ format: 'webp', quality: 42, lossless: true })
    expect(encodePlan(custom, 'jpeg')).toEqual({ format: 'jpeg', quality: 42, lossless: false })
  })
})

test('fitWithin shrinks the longest edge and never enlarges', () => {
  expect(fitWithin(4000, 3000, 1920)).toEqual({ width: 1920, height: 1440 })
  expect(fitWithin(3000, 4000, 1920)).toEqual({ width: 1440, height: 1920 })
  expect(fitWithin(800, 600, 1920)).toEqual({ width: 800, height: 600 })
  expect(fitWithin(800, 600, null)).toEqual({ width: 800, height: 600 })
})

describe('colourPlan', () => {
  test('profiles survive in JPEG, PNG and WebP', () => {
    expect(colourPlan('icc', 'jpeg')).toEqual({ decode: 'raw', profile: 'source' })
    expect(colourPlan('p3', 'webp')).toEqual({ decode: 'raw', profile: 'p3' })
  })

  test('AVIF, JPEG XL and unknown spaces convert to sRGB', () => {
    expect(colourPlan('icc', 'avif')).toEqual({ decode: 'srgb', converted: true })
    expect(colourPlan('other', 'png')).toEqual({ decode: 'srgb', converted: true })
    expect(colourPlan('srgb', 'jxl')).toEqual({ decode: 'srgb', converted: false })
  })
})

describe('canKeepOriginal', () => {
  const base = {
    source: 'jpeg' as const,
    target: 'jpeg' as const,
    resized: false,
    keepMetadata: false,
    orientation: 1,
  }

  test('only for the same format at the same size', () => {
    expect(canKeepOriginal(base)).toBe(true)
    expect(canKeepOriginal({ ...base, target: 'webp' })).toBe(false)
    expect(canKeepOriginal({ ...base, resized: true })).toBe(false)
    expect(canKeepOriginal({ ...base, source: 'avif', target: 'avif' })).toBe(false)
  })

  test('a rotated original needs its EXIF, so it is only kept along with it', () => {
    expect(canKeepOriginal({ ...base, orientation: 6 })).toBe(false)
    expect(canKeepOriginal({ ...base, orientation: 6, keepMetadata: true })).toBe(true)
  })
})

describe('workingPlan', () => {
  test('keeps Display P3 sources in P3, with their own profile when they carry one', () => {
    const p3 = displayP3Profile()
    expect(workingPlan('icc', p3)).toEqual({
      decode: 'raw',
      space: 'p3',
      icc: p3,
      converted: false,
    })
    expect(workingPlan('p3', undefined)).toEqual({ decode: 'raw', space: 'p3', converted: false })
  })

  test('converts every other space to sRGB, noting a lost gamut', () => {
    expect(workingPlan('srgb', undefined)).toEqual({
      decode: 'srgb',
      space: 'srgb',
      converted: false,
    })
    expect(workingPlan('icc', srgbProfile()).converted).toBe(true)
    expect(workingPlan('other', undefined).converted).toBe(true)
  })
})

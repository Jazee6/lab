import * as v from 'valibot'

import { HAS_LOSSLESS, OUTPUT_FORMATS, type OutputFormat } from './formats'

export type Preset = 'balanced' | 'high' | 'small'
export const PRESETS: readonly Preset[] = ['balanced', 'high', 'small']

/** Longest-edge limits offered as choices; any other value counts as a custom one. */
export const MAX_EDGES = [3840, 2560, 1920, 1080] as const
export const EDGE_LIMITS = { min: 16, max: 16384 } as const

const SettingsSchema = v.object({
  /** 'original' keeps each image's own format (HEIC → JPEG, GIF → PNG). */
  format: v.picklist(['original', ...OUTPUT_FORMATS]),
  preset: v.picklist([...PRESETS, 'custom']),
  /** Used when preset is 'custom'. */
  quality: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(100)),
  lossless: v.boolean(),
  /** Shrinks images whose longest edge is larger; null keeps every size. Never enlarges. */
  maxEdge: v.nullable(
    v.pipe(v.number(), v.integer(), v.minValue(EDGE_LIMITS.min), v.maxValue(EDGE_LIMITS.max)),
  ),
  /** Writes EXIF back (upright) into JPEG, PNG and WebP; GPS and the rest are dropped otherwise. */
  keepMetadata: v.boolean(),
})

export type Settings = v.InferOutput<typeof SettingsSchema>

export const DEFAULT_SETTINGS: Settings = {
  format: 'original',
  preset: 'balanced',
  quality: 75,
  lossless: false,
  maxEdge: null,
  keepMetadata: false,
}

/** Saved settings, with anything missing or invalid falling back to its default. */
export function parseSettings(value: unknown): Settings {
  const saved = typeof value === 'object' && value !== null ? value : {}
  const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS }
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const candidate = { ...DEFAULT_SETTINGS, [key]: (saved as Record<string, unknown>)[key] }
    if (v.is(SettingsSchema, candidate)) merged[key] = candidate[key]
  }
  return merged as Settings
}

/** Settings saved under an Entry's own key, with anything invalid falling back to its default. */
export function loadSettings(key: string): Settings {
  try {
    return parseSettings(JSON.parse(localStorage.getItem(key) ?? 'null'))
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(key: string, settings: Settings): void {
  try {
    localStorage.setItem(key, JSON.stringify(settings))
  } catch {
    // Storage full or blocked: the settings just won't be remembered.
  }
}

type Lossy = Exclude<OutputFormat, 'png'>

/**
 * Quality per preset and format. AVIF's scale runs lower than the others for the same look, so its
 * numbers are smaller.
 */
const PRESET_QUALITY: Record<Preset, Record<Lossy, number>> = {
  high: { jpeg: 88, webp: 88, avif: 70, jxl: 90 },
  balanced: { jpeg: 75, webp: 75, avif: 50, jxl: 75 },
  small: { jpeg: 60, webp: 60, avif: 35, jxl: 60 },
}

/** How hard oxipng tries; PNG stays lossless at every preset. Above 4 is not worth the time. */
const PNG_LEVEL: Record<Preset | 'custom', number> = { high: 2, balanced: 2, small: 4, custom: 3 }

/** What the encoder of one format is asked for. */
export type EncodePlan =
  { format: 'png'; level: number } | { format: Lossy; quality: number; lossless: boolean }

export function encodePlan(settings: Settings, format: OutputFormat): EncodePlan {
  if (format === 'png') return { format, level: PNG_LEVEL[settings.preset] }
  if (settings.preset === 'custom') {
    return {
      format,
      quality: settings.quality,
      lossless: settings.lossless && HAS_LOSSLESS[format],
    }
  }
  return { format, quality: PRESET_QUALITY[settings.preset][format], lossless: false }
}

/** The quality a preset uses for a format, shown when switching to custom. */
export function presetQuality(preset: Preset, format: OutputFormat): number | null {
  return format === 'png' ? null : PRESET_QUALITY[preset][format]
}

/** Width and height after applying the longest-edge limit; never enlarges. */
export function fitWithin(
  width: number,
  height: number,
  maxEdge: number | null,
): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (maxEdge === null || longest <= maxEdge) return { width, height }
  const scale = maxEdge / longest
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

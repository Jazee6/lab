/** The Adjustments, in the order the panel lists them. */
export const ADJUSTMENTS = [
  'exposure',
  'contrast',
  'highlights',
  'shadows',
  'temperature',
  'tint',
  'saturation',
  'vibrance',
  'sharpen',
  'blur',
  'vignette',
] as const

export type AdjustmentName = (typeof ADJUSTMENTS)[number]

/** Every Adjustment's value; 0 leaves the picture alone. */
export type Adjustments = Record<AdjustmentName, number>

/** Sharpen and blur only go one way; the rest run from −100 to 100. */
export const RANGE: Record<AdjustmentName, { min: number; max: number }> = {
  exposure: { min: -100, max: 100 },
  contrast: { min: -100, max: 100 },
  highlights: { min: -100, max: 100 },
  shadows: { min: -100, max: 100 },
  temperature: { min: -100, max: 100 },
  tint: { min: -100, max: 100 },
  saturation: { min: -100, max: 100 },
  vibrance: { min: -100, max: 100 },
  sharpen: { min: 0, max: 100 },
  blur: { min: 0, max: 100 },
  vignette: { min: -100, max: 100 },
}

export const NEUTRAL: Adjustments = Object.fromEntries(
  ADJUSTMENTS.map((name) => [name, 0]),
) as Adjustments

export const LOOKS = ['mono', 'fade', 'warm', 'cool', 'film'] as const
export type Look = (typeof LOOKS)[number]

/** What each Look sets; anything it leaves out goes back to neutral. */
const LOOK_VALUES: Record<Look, Partial<Adjustments>> = {
  mono: { saturation: -100, contrast: 15 },
  fade: { contrast: -25, shadows: 30, saturation: -20 },
  warm: { temperature: 30, tint: 5, vibrance: 10 },
  cool: { temperature: -30, tint: -5 },
  film: {
    contrast: 15,
    highlights: -20,
    shadows: 15,
    saturation: -15,
    temperature: 10,
    vignette: -25,
  },
}

export function lookValues(look: Look): Adjustments {
  return { ...NEUTRAL, ...LOOK_VALUES[look] }
}

/** The Look the Adjustments are set to exactly, if any; tweaking one value leaves the Look. */
export function currentLook(adjustments: Adjustments): Look | null {
  return (
    LOOKS.find((look) => {
      const values = lookValues(look)
      return ADJUSTMENTS.every((name) => values[name] === adjustments[name])
    }) ?? null
  )
}

export const isNeutral = (adjustments: Adjustments) =>
  ADJUSTMENTS.every((name) => adjustments[name] === 0)

import { type Adjustments, NEUTRAL } from './adjustments'
import { type Geometry, IDENTITY_GEOMETRY, type Point } from './geometry'

/** The colours Annotations and Watermarks come in. */
export const COLORS = [
  '#ef4444',
  '#f59e0b',
  '#22c55e',
  '#3b82f6',
  '#a855f7',
  '#ffffff',
  '#111111',
] as const
export type Color = (typeof COLORS)[number]

export const SIZES = ['small', 'medium', 'large'] as const
export type StrokeSize = (typeof SIZES)[number]

type Styled = { id: string; color: Color; size: StrokeSize }

/** Positions are in source pixels, so an Annotation stays on what it points at. */
export type Annotation =
  | (Styled & { kind: 'text'; at: Point; text: string })
  | (Styled & { kind: 'arrow'; from: Point; to: Point })
  | (Styled & { kind: 'rect' | 'ellipse'; a: Point; b: Point })
  | (Styled & { kind: 'pen'; points: Point[] })

export type AnnotationKind = Annotation['kind']

/** Opposite corners, in source pixels. */
export type Redaction = { id: string; style: 'mosaic' | 'blur'; a: Point; b: Point }

/** Text tiled across the whole result, at an angle. */
export type Watermark = { text: string; color: Color; size: StrokeSize; opacity: number }

export type Edit = {
  geometry: Geometry
  adjustments: Adjustments
  redactions: Redaction[]
  annotations: Annotation[]
  watermark: Watermark | null
}

export const BLANK_EDIT: Edit = {
  geometry: IDENTITY_GEOMETRY,
  adjustments: NEUTRAL,
  redactions: [],
  annotations: [],
  watermark: null,
}

/** Something that can be selected on the picture. */
export type Selection = { type: 'annotation' | 'redaction'; id: string }

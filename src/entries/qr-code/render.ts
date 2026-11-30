import { encodeQR, type ErrorCorrection } from 'qr'

/**
 * Turns text into a drawable QR model (modules, quiet zone, logo hole) and renders it as SVG or
 * onto a canvas. Both renderers read the same model, so the PNG and the SVG always match.
 */

export type Ecc = ErrorCorrection
export const ECC_LEVELS = ['low', 'medium', 'quartile', 'high'] as const satisfies readonly Ecc[]

/** The logo may cover at most this share of the symbol area (quiet zone excluded). */
export const MAX_LOGO_AREA = 0.2
export const MAX_LOGO_RATIO = Math.sqrt(MAX_LOGO_AREA)
export const MIN_LOGO_RATIO = 0.1

export type RenderOptions = {
  ecc: Ecc
  /** Quiet zone, in modules. */
  margin: number
  /** Output edge length in pixels. */
  size: number
  foreground: string
  background: string
  /** Logo edge length as a share of the symbol edge; null for no logo. */
  logoRatio: number | null
}

export type LogoBox = { x: number; y: number; size: number }

export type QrModel = {
  /** Symbol modules (quiet zone excluded), row-major; modules under the logo are cleared. */
  modules: boolean[][]
  /** Symbol edge in modules. */
  count: number
  margin: number
  /** Effective error correction (a logo forces `high`). */
  ecc: Ecc
  /** In symbol module coordinates. */
  logo: LogoBox | null
}

export type BuildError = 'empty' | 'too_long'

/** A logo forces the highest error correction so the covered modules can be recovered. */
export const effectiveEcc = (ecc: Ecc, logoRatio: number | null): Ecc =>
  logoRatio === null ? ecc : 'high'

export const clampLogoRatio = (ratio: number) =>
  Math.min(MAX_LOGO_RATIO, Math.max(MIN_LOGO_RATIO, ratio))

/** Centered square of whole modules whose area stays within MAX_LOGO_AREA. */
export function logoBox(count: number, ratio: number): LogoBox {
  let size = Math.floor(count * clampLogoRatio(ratio))
  while (size * size > count * count * MAX_LOGO_AREA) size--
  // Same parity as the symbol so the box sits exactly in the middle.
  if ((count - size) % 2 !== 0) size--
  size = Math.max(size, 1)
  const offset = (count - size) / 2
  return { x: offset, y: offset, size }
}

export function buildModel(
  text: string,
  opts: Pick<RenderOptions, 'ecc' | 'margin' | 'logoRatio'>,
): { ok: true; model: QrModel } | { ok: false; error: BuildError } {
  if (text === '') return { ok: false, error: 'empty' }
  const ecc = effectiveEcc(opts.ecc, opts.logoRatio)
  let raw: boolean[][]
  try {
    // qr requires a border of at least 1; strip it and apply our own quiet zone.
    raw = encodeQR(text, 'raw', { ecc, border: 1 })
  } catch {
    return { ok: false, error: 'too_long' }
  }
  const modules = raw.slice(1, -1).map((row) => row.slice(1, -1))
  const count = modules.length
  const logo = opts.logoRatio === null ? null : logoBox(count, opts.logoRatio)
  if (logo) {
    for (let y = logo.y; y < logo.y + logo.size; y++)
      for (let x = logo.x; x < logo.x + logo.size; x++) (modules[y] as boolean[])[x] = false
  }
  return {
    ok: true,
    model: { modules, count, margin: Math.max(0, Math.round(opts.margin)), ecc, logo },
  }
}

/** Edges of module i, snapped to whole pixels so neighbouring modules never leave a seam. */
const edge = (i: number, scale: number) => Math.round(i * scale)

/** Logo image rectangle in output pixels: the cleared box minus a small inset. */
export function logoRect(model: QrModel, size: number) {
  if (!model.logo) return null
  const scale = size / (model.count + 2 * model.margin)
  const inset = Math.max(0.5, model.logo.size * 0.08)
  const start = (model.margin + model.logo.x + inset) * scale
  const side = (model.logo.size - 2 * inset) * scale
  return { x: start, y: start, size: side }
}

const escapeAttr = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

export function toSvg(model: QrModel, opts: RenderOptions, logoDataUrl: string | null): string {
  const total = model.count + 2 * model.margin
  let d = ''
  model.modules.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      if (!row[x]) {
        x++
        continue
      }
      const start = x
      while (x < row.length && row[x]) x++
      d += `M${start + model.margin} ${y + model.margin}h${x - start}v1h-${x - start}z`
    }
  })
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${opts.size}" height="${opts.size}" shape-rendering="crispEdges">`,
    `<rect width="${total}" height="${total}" fill="${escapeAttr(opts.background)}"/>`,
    `<path fill="${escapeAttr(opts.foreground)}" d="${d}"/>`,
  ]
  const rect = logoRect(model, total)
  if (rect && logoDataUrl) {
    parts.push(
      `<image href="${escapeAttr(logoDataUrl)}" x="${rect.x}" y="${rect.y}" width="${rect.size}" height="${rect.size}" preserveAspectRatio="xMidYMid meet"/>`,
    )
  }
  parts.push('</svg>')
  return parts.join('')
}

/** Draws onto a canvas context sized `opts.size` × `opts.size`. */
export function drawToCanvas(
  ctx: CanvasRenderingContext2D,
  model: QrModel,
  opts: RenderOptions,
  logo: CanvasImageSource | null,
) {
  const scale = opts.size / (model.count + 2 * model.margin)
  ctx.fillStyle = opts.background
  ctx.fillRect(0, 0, opts.size, opts.size)
  ctx.fillStyle = opts.foreground
  model.modules.forEach((row, y) => {
    const y0 = edge(y + model.margin, scale)
    const y1 = edge(y + model.margin + 1, scale)
    row.forEach((on, x) => {
      if (!on) return
      const x0 = edge(x + model.margin, scale)
      ctx.fillRect(x0, y0, edge(x + model.margin + 1, scale) - x0, y1 - y0)
    })
  })
  const rect = logoRect(model, opts.size)
  if (rect && logo) {
    const w = 'width' in logo ? Number(logo.width) : rect.size
    const h = 'height' in logo ? Number(logo.height) : rect.size
    const fit = Math.min(rect.size / w, rect.size / h)
    const dw = w * fit
    const dh = h * fit
    ctx.drawImage(logo, rect.x + (rect.size - dw) / 2, rect.y + (rect.size - dh) / 2, dw, dh)
  }
}

// ---------------------------------------------------------------------------
// Colour checks

/** `#rgb` / `#rrggbb` → [r, g, b] in 0..255, or null. */
export function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const h =
    (m[1] as string).length === 3
      ? [...(m[1] as string)].map((c) => c + c).join('')
      : (m[1] as string)
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
}

/** WCAG relative luminance. */
const linear = (c: number) => {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

export function luminance([r, g, b]: [number, number, number]): number {
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

export const MIN_CONTRAST = 3

export type ColorIssue = 'invalid_color' | 'inverted' | 'low_contrast'

/** Many scanners only read dark-on-light codes with clear contrast. */
export function colorIssues(foreground: string, background: string): ColorIssue[] {
  const fg = parseHex(foreground)
  const bg = parseHex(background)
  if (!fg || !bg) return ['invalid_color']
  const lf = luminance(fg)
  const lb = luminance(bg)
  const issues: ColorIssue[] = []
  if (lf > lb) issues.push('inverted')
  if ((Math.max(lf, lb) + 0.05) / (Math.min(lf, lb) + 0.05) < MIN_CONTRAST)
    issues.push('low_contrast')
  return issues
}

import type { CSSProperties } from 'react'

/** Dark theme tokens from src/styles.css (.dark), as sRGB hex for the renderer. */
export const COLORS = {
  background: '#0a0a0a',
  foreground: '#fafafa',
  muted: '#a1a1a1',
}

/** The Lab mark: an "L" in a square, drawn on a 32-unit grid like scripts/seo/favicon.svg. */
export function Mark({
  size,
  background,
  foreground,
  radius = 7,
}: {
  size: number
  background: string
  foreground: string
  radius?: number
}) {
  const u = size / 32
  const bar = (style: CSSProperties) => (
    <div style={{ position: 'absolute', backgroundColor: foreground, ...style }} />
  )
  return (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        width: size,
        height: size,
        borderRadius: radius * u,
        backgroundColor: background,
      }}
    >
      {bar({ left: 10 * u, top: 8 * u, width: 4 * u, height: 16 * u })}
      {bar({ left: 10 * u, top: 20 * u, width: 12 * u, height: 4 * u })}
    </div>
  )
}

/** 1200×630 social card: mark and site name, the page title and summary, then its address. */
export function Card({
  title,
  summary,
  address,
}: {
  title: string
  summary: string
  address: string
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        padding: '72px 80px',
        backgroundColor: COLORS.background,
        color: COLORS.foreground,
        fontFamily: 'Geist, Noto Sans SC',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
        <Mark size={56} background={COLORS.foreground} foreground={COLORS.background} />
        <div style={{ fontSize: 36, fontWeight: 600 }}>Lab</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 28, marginTop: 'auto' }}>
        <div style={{ fontSize: 84, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.1 }}>
          {title}
        </div>
        <div style={{ fontSize: 38, lineHeight: 1.4, color: COLORS.muted, maxWidth: 980 }}>
          {summary}
        </div>
      </div>
      <div style={{ marginTop: 'auto', fontSize: 28, color: COLORS.muted }}>{address}</div>
    </div>
  )
}

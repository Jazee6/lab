import { markSvg, svgDataUri } from './mark'

/** Dark theme tokens from src/styles.css (.dark), as sRGB hex for the renderer. */
export const COLORS = {
  background: '#0a0a0a',
  foreground: '#fafafa',
  muted: '#a1a1a1',
}

/** The site mark (see mark.ts) as an image element. */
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
  return (
    <img
      src={svgDataUri(markSvg({ background, foreground, radius }))}
      width={size}
      height={size}
      style={{ width: size, height: size }}
    />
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

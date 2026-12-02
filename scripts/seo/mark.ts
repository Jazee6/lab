import { FlaskConical } from 'lucide-react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

/** The site mark: Lucide's flask-conical (stroked in currentColor), centered on a square tile. */
const ICON = renderToStaticMarkup(
  createElement(FlaskConical, { x: 5, y: 5, width: 22, height: 22, color: 'currentColor' }),
)

/** Fixed colors, for raster icons and social cards. */
export function markSvg({
  background,
  foreground,
  radius,
}: {
  background: string
  foreground: string
  radius: number
}): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" color="${foreground}"><rect width="32" height="32" rx="${radius}" fill="${background}"/>${ICON}</svg>`
}

/** Browser favicon: the bare icon, stroked to contrast with the browser's color scheme. */
export function faviconSvg(light: string, dark: string): string {
  const icon = renderToStaticMarkup(createElement(FlaskConical, { color: 'currentColor' }))
  return icon.replace(
    '>',
    `><style>svg{color:${dark}}@media (prefers-color-scheme: dark){svg{color:${light}}}</style>`,
  )
}

export const svgDataUri = (svg: string) => `data:image/svg+xml;base64,${btoa(svg)}`

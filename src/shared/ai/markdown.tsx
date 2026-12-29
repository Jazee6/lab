import { lazy, Suspense } from 'react'

const Streamdown = lazy(() => import('streamdown').then((m) => ({ default: m.Streamdown })))

/** Model output rendered as Markdown; Streamdown copes with half-finished syntax while streaming. */
export function Markdown({ children, streaming }: { children: string; streaming?: boolean }) {
  return (
    <Suspense fallback={<div className="text-sm whitespace-pre-wrap">{children}</div>}>
      <Streamdown className="text-sm" isAnimating={streaming}>
        {children}
      </Streamdown>
    </Suspense>
  )
}

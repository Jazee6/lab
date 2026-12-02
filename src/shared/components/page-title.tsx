import type { ReactNode } from 'react'

/** A page's h1, with an optional status right beside it and the primary action at the far end. */
export function PageTitle({
  title,
  status,
  action,
}: {
  title: string
  status?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <h1 className="font-heading text-2xl font-semibold">{title}</h1>
      {status}
      {action && <div className="ms-auto">{action}</div>}
    </div>
  )
}

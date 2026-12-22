import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

/** A page's h1, led by the Entry's icon, with an optional status right beside it and the primary action at the far end. */
export function PageTitle({
  title,
  icon: Icon,
  status,
  action,
}: {
  title: string
  icon?: LucideIcon
  status?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <h1 className="font-heading flex items-center gap-2.5 text-2xl font-semibold">
        {Icon && <Icon aria-hidden className="vt-entry-icon text-muted-foreground size-6" />}
        {title}
      </h1>
      {status}
      {action && <div className="ms-auto">{action}</div>}
    </div>
  )
}

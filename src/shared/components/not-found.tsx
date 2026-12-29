import { Link } from '@tanstack/react-router'

import { m } from '@/paraglide/messages.js'
import { buttonVariants } from '@/shared/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/shared/ui/empty'

export function NotFound() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>{m.not_found_title()}</EmptyTitle>
        <EmptyDescription>{m.not_found_description()}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link to="/" className={buttonVariants({ variant: 'outline' })}>
          {m.not_found_home()}
        </Link>
      </EmptyContent>
    </Empty>
  )
}

import { Link } from '@tanstack/react-router'

import { m } from '@/paraglide/messages.js'
import { Button } from '@/shared/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/shared/ui/empty'

export function NotFound() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>{m.not_found_title()}</EmptyTitle>
        <EmptyDescription>{m.not_found_description()}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" nativeButton={false} render={<Link to="/" />}>
          {m.not_found_home()}
        </Button>
      </EmptyContent>
    </Empty>
  )
}

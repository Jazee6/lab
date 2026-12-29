import type { ComponentProps } from 'react'

/** An Entry page's frame: as wide as the header, and tall enough for an empty state to fill the screen. */
export function EntryPage(props: Omit<ComponentProps<'div'>, 'className'>) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8" {...props} />
  )
}

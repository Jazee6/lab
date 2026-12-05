import { createFileRoute } from '@tanstack/react-router'

import entry from '@/entries/local-ai/entry'
import { LocalAiPage } from '@/entries/local-ai/page'
import { DEFAULT_TASK, parseTask, type Task } from '@/entries/local-ai/tasks'
import { getLocale } from '@/paraglide/runtime.js'
import { entryHead } from '@/shared/seo/head'

export const Route = createFileRoute('/local-ai')({
  validateSearch: (search: Record<string, unknown>): { task?: Task } => {
    const task = parseTask(search.task)
    return task && task !== DEFAULT_TASK ? { task } : {}
  },
  staticData: { wide: true },
  head: () => entryHead(entry, getLocale()),
  component: LocalAiRoute,
})

function LocalAiRoute() {
  const { task } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <LocalAiPage
      task={task ?? DEFAULT_TASK}
      onTaskChange={(next) =>
        void navigate({ search: next === DEFAULT_TASK ? {} : { task: next }, replace: true })
      }
    />
  )
}

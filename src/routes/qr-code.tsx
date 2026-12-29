import { createFileRoute } from '@tanstack/react-router'

import entry from '@/entries/qr-code/entry'
import { QrCodePage } from '@/entries/qr-code/page'
import { getLocale } from '@/paraglide/runtime.js'
import { entryHead } from '@/shared/seo/head'

export const Route = createFileRoute('/qr-code')({
  validateSearch: (search: Record<string, unknown>): { tab?: 'decode' } =>
    search.tab === 'decode' ? { tab: 'decode' } : {},
  head: () => entryHead(entry, getLocale()),
  component: QrCodeRoute,
})

function QrCodeRoute() {
  const { tab } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <QrCodePage
      tab={tab ?? 'generate'}
      onTabChange={(next) =>
        void navigate({ search: next === 'decode' ? { tab: 'decode' } : {}, replace: true })
      }
    />
  )
}

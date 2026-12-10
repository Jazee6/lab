import { createFileRoute } from '@tanstack/react-router'

import entry from '@/entries/image-editor/entry'
import { ImageEditorPage } from '@/entries/image-editor/page'
import { getLocale } from '@/paraglide/runtime.js'
import { entryHead } from '@/shared/seo/head'

export const Route = createFileRoute('/image-editor')({
  staticData: { wide: true },
  head: () => entryHead(entry, getLocale()),
  component: ImageEditorPage,
})

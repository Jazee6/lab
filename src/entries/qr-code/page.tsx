import { useEffect, useEffectEvent } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { EntryPage } from '@/shared/components/entry-page'
import { PageTitle } from '@/shared/components/page-title'
import { entryIcons } from '@/shared/registry/icons'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/tabs'

import { DecodePanel } from './decode-panel'
import entry from './entry'
import { GeneratePanel } from './generate-panel'
import { useDecoder } from './use-decoder'

export type QrTab = 'generate' | 'decode'

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !==
    null

export function QrCodePage({
  tab,
  onTabChange,
}: {
  tab: QrTab
  onTabChange: (tab: QrTab) => void
}) {
  const decoder = useDecoder()
  const decodePasted = useEffectEvent((image: Blob) => {
    void decoder.decode(image)
    onTabChange('decode')
  })

  // Pasting an image anywhere decodes it; pasting text into a field still works as usual.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const data = e.clipboardData
      const image = [...(data?.files ?? [])].find((f) => f.type.startsWith('image/'))
      if (!data || !image) return
      if (isEditable(e.target) && data.types.includes('text/plain')) return
      e.preventDefault()
      decodePasted(image)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [])

  return (
    <EntryPage>
      <Tabs
        className="flex-1"
        value={tab}
        onValueChange={(v) => {
          // Leaving the Decode tab releases the camera instead of resuming it on return.
          if (v !== 'decode' && decoder.state.status === 'camera') decoder.reset()
          onTabChange(v as QrTab)
        }}
      >
        <PageTitle
          title={entry.title[getLocale()]}
          icon={entryIcons[entry.icon]}
          action={
            <TabsList>
              <TabsTrigger value="generate">{m.qr_code__tab_generate()}</TabsTrigger>
              <TabsTrigger value="decode">{m.qr_code__tab_decode()}</TabsTrigger>
            </TabsList>
          }
        />
        <TabsContent value="generate" keepMounted className="pt-4">
          <GeneratePanel />
        </TabsContent>
        <TabsContent value="decode" className="flex flex-col pt-4">
          <DecodePanel decoder={decoder} />
        </TabsContent>
      </Tabs>
    </EntryPage>
  )
}

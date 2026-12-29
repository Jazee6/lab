import { DownloadIcon, ImagePlusIcon, ImageUpIcon, Trash2Icon } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { EntryPage } from '@/shared/components/entry-page'
import { PageTitle } from '@/shared/components/page-title'
import { outputName, uniqueNames } from '@/shared/image/formats'
import { entryIcons } from '@/shared/registry/icons'
import { Button } from '@/shared/ui/button'
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from '@/shared/ui/empty'
import { Spinner } from '@/shared/ui/spinner'
import { toast } from '@/shared/ui/toast'

import { CompareDialog } from './compare-dialog'
import entry from './entry'
import { download, ImageList } from './image-list'
import { SettingsPanel } from './settings-panel'
import { formatBytes, formatChange } from './size'
import { isImageFile, useCompressor } from './use-compressor'

const ACCEPT = 'image/*,.heic,.heif,.jxl,.avif'

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !==
    null

export function ImageCompressorPage() {
  const compressor = useCompressor()
  const { items, settings } = compressor
  const [dragging, setDragging] = useState(false)
  const [comparing, setComparing] = useState<string | null>(null)
  const [zipping, setZipping] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const locale = getLocale()

  const addFiles = useEffectEvent((files: Iterable<File>) => {
    const list = [...files]
    if (list.length > 0 && compressor.add(list) === 0) {
      toast.add({ title: m.image_compressor__no_images(), type: 'error' })
    }
  })

  // Pasting images anywhere adds them; pasting text into a field still works as usual.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const data = e.clipboardData
      const images = [...(data?.files ?? [])].filter(isImageFile)
      if (!data || images.length === 0) return
      if (isEditable(e.target) && data.types.includes('text/plain')) return
      e.preventDefault()
      addFiles(images)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [])

  const done = items.filter((it) => it.result)
  const before = done.reduce((n, it) => n + it.file.size, 0)
  const after = done.reduce((n, it) => n + (it.result?.blob.size ?? 0), 0)
  const working = items.some((it) => it.status === 'working')

  async function downloadAll() {
    setZipping(true)
    try {
      const { downloadZip } = await import('client-zip')
      const names = uniqueNames(done.map((it) => outputName(it.file.name, it.result!.format)))
      const blob = await downloadZip(
        done.map((it, i) => ({
          name: names[i]!,
          input: it.result!.blob,
          lastModified: new Date(it.file.lastModified),
        })),
      ).blob()
      const url = URL.createObjectURL(blob)
      download(url, 'images.zip')
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch {
      toast.add({ title: m.image_compressor__zip_failed(), type: 'error' })
    } finally {
      setZipping(false)
    }
  }

  const input = (
    <input
      ref={fileRef}
      type="file"
      accept={ACCEPT}
      multiple
      hidden
      aria-label={m.image_compressor__add_images()}
      onChange={(e) => {
        addFiles(e.target.files ?? [])
        e.target.value = ''
      }}
    />
  )

  return (
    <EntryPage
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        addFiles(e.dataTransfer.files)
      }}
    >
      {input}
      <PageTitle
        title={entry.title[locale]}
        icon={entryIcons[entry.icon]}
        action={
          items.length > 0 && (
            <Button variant="outline" onClick={() => fileRef.current?.click()}>
              <ImagePlusIcon data-icon="inline-start" />
              {m.image_compressor__add_images()}
            </Button>
          )
        }
      />
      {items.length === 0 ? (
        <Empty
          className={dragging ? 'border-primary min-h-80 border' : 'min-h-80 border border-dashed'}
        >
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ImageUpIcon />
            </EmptyMedia>
            <EmptyTitle>{m.image_compressor__drop_title()}</EmptyTitle>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={() => fileRef.current?.click()}>
              <ImagePlusIcon data-icon="inline-start" />
              {m.image_compressor__choose_images()}
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_19rem]">
          <aside className="lg:sticky lg:top-20 lg:order-last lg:self-start">
            <SettingsPanel settings={settings} onChange={compressor.update} />
          </aside>
          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex min-h-9 flex-wrap items-center gap-3">
              <p className="text-muted-foreground flex items-center gap-2 text-sm tabular-nums">
                {working && <Spinner />}
                {done.length > 0 &&
                  m.image_compressor__total({
                    before: formatBytes(before, locale),
                    after: formatBytes(after, locale),
                    change: formatChange(before, after, locale),
                  })}
              </p>
              <div className="ms-auto flex gap-2">
                <Button variant="ghost" onClick={compressor.clear}>
                  <Trash2Icon data-icon="inline-start" />
                  {m.image_compressor__clear()}
                </Button>
                <Button
                  disabled={done.length === 0 || working || zipping}
                  onClick={() => void downloadAll()}
                >
                  {zipping ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <DownloadIcon data-icon="inline-start" />
                  )}
                  {m.image_compressor__download_all()}
                </Button>
              </div>
            </div>
            <div className={dragging ? 'ring-primary rounded-2xl ring-2 ring-offset-4' : undefined}>
              <ImageList
                items={items}
                onOpen={setComparing}
                onRemove={compressor.remove}
                onRetry={compressor.retry}
              />
            </div>
          </div>
        </div>
      )}
      <CompareDialog
        item={items.find((it) => it.id === comparing) ?? null}
        onClose={() => setComparing(null)}
        preview={compressor.preview}
      />
    </EntryPage>
  )
}

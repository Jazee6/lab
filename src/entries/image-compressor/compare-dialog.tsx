import { GripVerticalIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { useMediaQuery } from '@/shared/hooks/use-media-query'
import { Badge } from '@/shared/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/ui/dialog'
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/shared/ui/drawer'
import { Spinner } from '@/shared/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group'

import { formatBytes } from './size'
import type { ImageItem } from './use-compressor'

/** Whether this browser can draw the image itself; if not, the codec worker makes a PNG. */
async function displayable(blob: Blob): Promise<boolean> {
  try {
    const bitmap = await createImageBitmap(blob)
    bitmap.close()
    return true
  } catch {
    return false
  }
}

type Sources = { original: string; result: string }

function useSources(
  item: ImageItem | null,
  preview: (blob: Blob) => Promise<Blob | null>,
): Sources | null | 'failed' {
  // Tagged with the result it was made for, so a stale one reads as still loading.
  const [loaded, setLoaded] = useState<{ for: Blob; value: Sources | 'failed' } | null>(null)
  const result = item?.result
  useEffect(() => {
    if (!item || !result) return
    let cancelled = false
    const created: string[] = []
    const urlFor = async (blob: Blob, existing?: string) => {
      if (await displayable(blob)) {
        if (existing) return existing
        const url = URL.createObjectURL(blob)
        created.push(url)
        return url
      }
      const png = await preview(blob)
      if (!png) throw new Error('No preview')
      const url = URL.createObjectURL(png)
      created.push(url)
      return url
    }
    Promise.all([urlFor(item.file), urlFor(result.blob, result.url)]).then(
      ([original, resultUrl]) => {
        if (cancelled) return
        setLoaded({ for: result.blob, value: { original, result: resultUrl } })
      },
      () => {
        if (!cancelled) setLoaded({ for: result.blob, value: 'failed' })
      },
    )
    return () => {
      cancelled = true
      for (const url of created) URL.revokeObjectURL(url)
    }
  }, [item, result, preview])
  return loaded && loaded.for === result?.blob ? loaded.value : null
}

/** Original and result on top of each other, split by a draggable divider; fits or shows actual pixels. */
export function CompareDialog({
  item,
  onClose,
  preview,
}: {
  item: ImageItem | null
  onClose: () => void
  preview: (blob: Blob) => Promise<Blob | null>
}) {
  const desktop = useMediaQuery('(min-width: 48rem)')
  const [split, setSplit] = useState(50)
  const [zoom, setZoom] = useState<'fit' | 'actual'>('fit')
  // Kept while the dialog animates out, so its content doesn't vanish halfway through closing.
  const [shown, setShown] = useState(item)
  if (item && item !== shown) setShown(item)
  const current = item ?? shown
  const sources = useSources(current, preview)
  const stageRef = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)

  const moveTo = (clientX: number) => {
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return
    setSplit(Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100)))
  }
  const locale = getLocale()
  const open = item !== null && item.result !== undefined
  const title = current?.file.name ?? ''

  const result = current?.result
  const ratio = result ? result.width / result.height : 1
  const stage = result && (
    <div
      ref={stageRef}
      className="bg-muted relative mx-auto overflow-hidden rounded-xl"
      style={
        zoom === 'actual'
          ? { width: result.width, aspectRatio: ratio }
          : // Sized from the known dimensions, so nothing moves when the images arrive.
            { width: `min(100%, calc(65vh * ${ratio}))`, aspectRatio: ratio }
      }
    >
      {sources === 'failed' ? (
        <p className="text-muted-foreground absolute inset-0 flex items-center justify-center p-6 text-center text-sm">
          {m.image_compressor__preview_failed()}
        </p>
      ) : !sources ? (
        <div className="absolute inset-0 flex items-center justify-center">
          <Spinner />
        </div>
      ) : (
        <>
          <img
            src={sources.original}
            alt={m.image_compressor__original()}
            draggable={false}
            className="absolute inset-0 block size-full"
          />
          <img
            src={sources.result}
            alt={m.image_compressor__result()}
            draggable={false}
            className="absolute inset-0 block size-full"
            style={{ clipPath: `inset(0 0 0 ${split}%)` }}
          />
          <div
            role="slider"
            tabIndex={0}
            aria-label={m.image_compressor__divider()}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(split)}
            className="group/divider absolute inset-y-0 flex w-8 -translate-x-1/2 cursor-ew-resize touch-none justify-center focus-visible:outline-none"
            style={{ left: `${split}%` }}
            onPointerDown={(e) => {
              dragging.current = true
              moveTo(e.clientX)
              // Keeps the drag going when the pointer leaves the line.
              try {
                e.currentTarget.setPointerCapture(e.pointerId)
              } catch {
                // An inactive pointer can't be captured; dragging still works over the line.
              }
            }}
            onPointerMove={(e) => {
              if (dragging.current) moveTo(e.clientX)
            }}
            onPointerUp={() => {
              dragging.current = false
            }}
            onPointerCancel={() => {
              dragging.current = false
            }}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 10 : 2
              if (e.key === 'ArrowLeft') setSplit((s) => Math.max(0, s - step))
              else if (e.key === 'ArrowRight') setSplit((s) => Math.min(100, s + step))
              else return
              e.preventDefault()
            }}
          >
            <div className="bg-background h-full w-0.5 shadow" />
            <div className="bg-background text-foreground group-focus-visible/divider:ring-ring/50 absolute top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full shadow-md group-focus-visible/divider:ring-3">
              <GripVerticalIcon aria-hidden className="size-4" />
            </div>
          </div>
        </>
      )}
    </div>
  )

  const body = result && (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="max-h-[65vh] w-full overflow-auto rounded-xl">{stage}</div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <Badge variant="outline" className="tabular-nums">
          {m.image_compressor__original()} · {formatBytes(current?.file.size ?? 0, locale)}
        </Badge>
        <ToggleGroup
          variant="outline-solid"
          size="sm"
          value={[zoom]}
          onValueChange={(v) => v[0] && setZoom(v[0] as 'fit' | 'actual')}
        >
          <ToggleGroupItem value="fit">{m.image_compressor__zoom_fit()}</ToggleGroupItem>
          <ToggleGroupItem value="actual">100%</ToggleGroupItem>
        </ToggleGroup>
        <Badge variant="outline" className="tabular-nums">
          {m.image_compressor__result()} · {formatBytes(result.blob.size, locale)}
        </Badge>
      </div>
    </div>
  )

  const onOpenChange = (next: boolean) => {
    if (!next) onClose()
  }

  if (desktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle className="truncate">{title}</DialogTitle>
          </DialogHeader>
          {body}
        </DialogContent>
      </Dialog>
    )
  }
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle className="truncate">{title}</DrawerTitle>
        </DrawerHeader>
        <div className="px-4 pb-4">{body}</div>
      </DrawerContent>
    </Drawer>
  )
}

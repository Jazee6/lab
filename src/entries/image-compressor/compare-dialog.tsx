import { useEffect, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { useMediaQuery } from '@/shared/hooks/use-media-query'
import { Badge } from '@/shared/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/ui/dialog'
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/shared/ui/drawer'
import { Slider } from '@/shared/ui/slider'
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
  const sources = useSources(item, preview)
  const locale = getLocale()
  const open = item !== null && item.result !== undefined
  const title = item?.file.name ?? ''

  const body =
    sources === 'failed' ? (
      <p className="text-muted-foreground py-12 text-center text-sm">
        {m.image_compressor__preview_failed()}
      </p>
    ) : !sources || !item?.result ? (
      <div className="flex justify-center py-12">
        <Spinner />
      </div>
    ) : (
      <div className="flex min-h-0 flex-col gap-4">
        <div className="bg-muted max-h-[65vh] overflow-auto rounded-xl">
          <div
            className="relative"
            style={zoom === 'actual' ? { width: item.result.width } : undefined}
          >
            <img
              src={sources.original}
              alt={m.image_compressor__original()}
              className="block w-full"
            />
            <img
              src={sources.result}
              alt={m.image_compressor__result()}
              className="absolute inset-0 block size-full"
              style={{ clipPath: `inset(0 0 0 ${split}%)` }}
            />
            <div
              aria-hidden
              className="bg-background absolute inset-y-0 w-0.5 -translate-x-1/2"
              style={{ left: `${split}%` }}
            />
          </div>
        </div>
        <Slider
          aria-label={m.image_compressor__divider()}
          min={0}
          max={100}
          step={1}
          value={[split]}
          onValueChange={(value) => {
            const next = Array.isArray(value) ? value[0] : value
            if (typeof next === 'number') setSplit(next)
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <Badge variant="outline" className="tabular-nums">
            {m.image_compressor__original()} · {formatBytes(item.file.size, locale)}
          </Badge>
          <ToggleGroup
            variant="outline"
            size="sm"
            value={[zoom]}
            onValueChange={(v) => v[0] && setZoom(v[0] as 'fit' | 'actual')}
          >
            <ToggleGroupItem value="fit">{m.image_compressor__zoom_fit()}</ToggleGroupItem>
            <ToggleGroupItem value="actual">100%</ToggleGroupItem>
          </ToggleGroup>
          <Badge variant="outline" className="tabular-nums">
            {m.image_compressor__result()} · {formatBytes(item.result.blob.size, locale)}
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
        <DialogContent className="sm:max-w-4xl">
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

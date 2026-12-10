import { DownloadIcon, ImageIcon, RotateCwIcon, XIcon } from 'lucide-react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { outputName } from '@/shared/image/formats'
import type { Note } from '@/shared/image/protocol'
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '@/shared/ui/item'
import { Spinner } from '@/shared/ui/spinner'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui/tooltip'

import { FORMAT_LABEL } from './settings-panel'
import { formatBytes, formatChange, percentChange } from './size'
import type { ImageItem } from './use-compressor'

const NOTE_LABEL: Record<Note, () => string> = {
  original: m.image_compressor__note_original,
  srgb: m.image_compressor__note_srgb,
  'metadata-dropped': m.image_compressor__note_metadata_dropped,
  'first-frame': m.image_compressor__note_first_frame,
}

const NOTE_DETAIL: Record<Note, () => string> = {
  original: m.image_compressor__note_original_detail,
  srgb: m.image_compressor__note_srgb_detail,
  'metadata-dropped': m.image_compressor__note_metadata_dropped_detail,
  'first-frame': m.image_compressor__note_first_frame_detail,
}

export function download(url: string, name: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
}

/** Every image with its thumbnail, size before and after, notes and actions. */
export function ImageList({
  items,
  onOpen,
  onRemove,
  onRetry,
}: {
  items: ImageItem[]
  onOpen: (id: string) => void
  onRemove: (id: string) => void
  onRetry: (id: string) => void
}) {
  const locale = getLocale()
  return (
    <ItemGroup>
      {items.map((item) => {
        const { result } = item
        const smaller = result ? percentChange(item.file.size, result.blob.size) < 0 : false
        return (
          <Item key={item.id} variant="outline">
            <ItemMedia variant="image">
              <button
                type="button"
                className="bg-muted flex size-full items-center justify-center disabled:cursor-default"
                aria-label={m.image_compressor__compare_named({ name: item.file.name })}
                disabled={!result}
                onClick={() => onOpen(item.id)}
              >
                {item.thumbnail ? (
                  <img src={item.thumbnail} alt="" className="size-full object-cover" />
                ) : (
                  <ImageIcon aria-hidden className="text-muted-foreground" />
                )}
              </button>
            </ItemMedia>
            <ItemContent className="min-w-0">
              <ItemTitle className="w-full min-w-0">
                <button
                  type="button"
                  className="truncate text-left disabled:cursor-default"
                  disabled={!result}
                  onClick={() => onOpen(item.id)}
                >
                  {item.file.name}
                </button>
              </ItemTitle>
              <ItemDescription className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {item.status === 'error' ? (
                  <span className="text-destructive">
                    {item.error === 'unsupported'
                      ? m.image_compressor__error_unsupported()
                      : m.image_compressor__error_failed()}
                  </span>
                ) : (
                  <>
                    <span className="tabular-nums">
                      {formatBytes(item.file.size, locale)}
                      {result && ` → ${formatBytes(result.blob.size, locale)}`}
                    </span>
                    {result && (
                      <Badge variant={smaller ? 'secondary' : 'outline'} className="tabular-nums">
                        {formatChange(item.file.size, result.blob.size, locale)}
                      </Badge>
                    )}
                    {result && (
                      <span>
                        {FORMAT_LABEL[result.format]} · {result.width}×{result.height}
                      </span>
                    )}
                    {result?.notes.map((note) => (
                      <Tooltip key={note}>
                        <TooltipTrigger render={<Badge variant="outline" />}>
                          {NOTE_LABEL[note]()}
                        </TooltipTrigger>
                        <TooltipContent>{NOTE_DETAIL[note]()}</TooltipContent>
                      </Tooltip>
                    ))}
                  </>
                )}
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              {item.status === 'working' && <Spinner aria-label={m.image_compressor__working()} />}
              {item.status === 'error' && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={m.image_compressor__retry()}
                  onClick={() => onRetry(item.id)}
                >
                  <RotateCwIcon />
                </Button>
              )}
              {result && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={m.image_compressor__download_named({ name: item.file.name })}
                  onClick={() => download(result.url, outputName(item.file.name, result.format))}
                >
                  <DownloadIcon />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={m.image_compressor__remove_named({ name: item.file.name })}
                onClick={() => onRemove(item.id)}
              >
                <XIcon />
              </Button>
            </ItemActions>
          </Item>
        )
      })}
    </ItemGroup>
  )
}

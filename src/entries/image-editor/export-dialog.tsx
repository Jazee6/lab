import { DownloadIcon } from 'lucide-react'
import { useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { useMediaQuery } from '@/shared/hooks/use-media-query'
import { EXTENSION, OUTPUT_FORMATS, type OutputFormat } from '@/shared/image/formats'
import type { Note } from '@/shared/image/protocol'
import {
  fitWithin,
  loadSettings,
  MAX_EDGES,
  type Preset,
  presetQuality,
  PRESETS,
  saveSettings,
  type Settings,
} from '@/shared/image/settings'
import { Button } from '@/shared/ui/button'
import { Checkbox } from '@/shared/ui/checkbox'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui/dialog'
import { Drawer, DrawerContent, DrawerFooter, DrawerHeader, DrawerTitle } from '@/shared/ui/drawer'
import { Field, FieldGroup, FieldLabel } from '@/shared/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui/select'
import { Slider } from '@/shared/ui/slider'
import { Spinner } from '@/shared/ui/spinner'
import { toast } from '@/shared/ui/toast'
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group'

import type { Size } from './geometry'
import type { Editor } from './use-editor'

const SETTINGS_KEY = 'image-editor:settings'

const FORMAT_LABEL: Record<OutputFormat, string> = {
  jpeg: 'JPEG',
  png: 'PNG',
  webp: 'WebP',
  avif: 'AVIF',
  jxl: 'JPEG XL',
}

const PRESET_LABEL: Record<Preset | 'custom', () => string> = {
  balanced: m.image_editor__preset_balanced,
  high: m.image_editor__preset_high,
  small: m.image_editor__preset_small,
  custom: m.image_editor__preset_custom,
}

const NOTE: Partial<Record<Note, () => string>> = {
  srgb: m.image_editor__note_srgb,
  'metadata-dropped': m.image_editor__note_metadata_dropped,
}

/** The file name for a result: the original's name with the format's extension and "-edited". */
export function editedName(name: string, format: OutputFormat): string {
  const base = name.replace(/\.[^./\\]+$/, '') || 'image'
  return `${base}-edited.${EXTENSION[format]}`
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Format, compression, size and metadata of the downloaded result. */
export function ExportDialog({
  open,
  onOpenChange,
  editor,
  output,
  name,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editor: Editor
  output: Size
  name: string
}) {
  const desktop = useMediaQuery('(min-width: 48rem)')
  const [settings, setSettings] = useState<Settings>(() => loadSettings(SETTINGS_KEY))
  const [working, setWorking] = useState(false)
  const update = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch }
    setSettings(next)
    saveSettings(SETTINGS_KEY, next)
  }
  const final = fitWithin(output.width, output.height, settings.maxEdge)
  const edges = MAX_EDGES.filter((edge) => edge < Math.max(output.width, output.height))
  const sizeItems = [
    {
      value: 'original',
      label: m.image_editor__size_full({ width: output.width, height: output.height }),
    },
    ...edges.map((edge) => ({ value: String(edge), label: `${edge} px` })),
  ]
  const sizeValue =
    settings.maxEdge !== null && (edges as number[]).includes(settings.maxEdge)
      ? String(settings.maxEdge)
      : 'original'
  const losslessApplies = settings.format !== 'jpeg' && settings.format !== 'png'

  async function save() {
    setWorking(true)
    try {
      const result = await editor.exportImage({
        ...settings,
        maxEdge: sizeValue === 'original' ? null : settings.maxEdge,
      })
      if (!result) {
        toast.add({ title: m.image_editor__export_failed(), type: 'error' })
        return
      }
      download(result.blob, editedName(name, result.format))
      const notes = result.notes.flatMap((note) => NOTE[note]?.() ?? [])
      if (notes.length > 0) toast.add({ title: notes.join(' '), type: 'info' })
      onOpenChange(false)
    } catch {
      toast.add({ title: m.image_editor__export_failed(), type: 'error' })
    } finally {
      setWorking(false)
    }
  }

  const body = (
    <FieldGroup>
      <Field>
        <FieldLabel id="image-editor-format">{m.image_editor__format()}</FieldLabel>
        <ToggleGroup
          variant="outline-solid"
          className="flex-wrap"
          aria-labelledby="image-editor-format"
          value={[settings.format]}
          onValueChange={(v) => v[0] && update({ format: v[0] as Settings['format'] })}
        >
          <ToggleGroupItem value="original">{m.image_editor__format_original()}</ToggleGroupItem>
          {OUTPUT_FORMATS.map((format) => (
            <ToggleGroupItem key={format} value={format}>
              {FORMAT_LABEL[format]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>
      <Field>
        <FieldLabel id="image-editor-preset">{m.image_editor__quality()}</FieldLabel>
        <ToggleGroup
          variant="outline-solid"
          className="flex-wrap"
          aria-labelledby="image-editor-preset"
          value={[settings.preset]}
          onValueChange={(v) => {
            const preset = v[0] as Settings['preset'] | undefined
            if (!preset) return
            const format = settings.format === 'original' ? 'jpeg' : settings.format
            const from =
              settings.preset === 'custom' ? null : presetQuality(settings.preset, format)
            update(preset === 'custom' && from !== null ? { preset, quality: from } : { preset })
          }}
        >
          {[...PRESETS, 'custom' as const].map((preset) => (
            <ToggleGroupItem key={preset} value={preset}>
              {PRESET_LABEL[preset]()}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>
      {settings.preset === 'custom' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <div className="flex items-center justify-between gap-3">
              <FieldLabel id="image-editor-quality">{m.image_editor__quality_value()}</FieldLabel>
              <span className="text-muted-foreground text-sm tabular-nums">
                {settings.lossless && losslessApplies ? '—' : settings.quality}
              </span>
            </div>
            <Slider
              aria-labelledby="image-editor-quality"
              min={1}
              max={100}
              step={1}
              disabled={settings.lossless && losslessApplies}
              value={[settings.quality]}
              onValueChange={(value) => {
                const next = Array.isArray(value) ? value[0] : value
                if (typeof next === 'number') update({ quality: next })
              }}
            />
          </Field>
          {losslessApplies && (
            <Field orientation="horizontal" className="self-end">
              <Checkbox
                id="image-editor-lossless"
                checked={settings.lossless}
                onCheckedChange={(checked) => update({ lossless: checked === true })}
              />
              <FieldLabel htmlFor="image-editor-lossless">{m.image_editor__lossless()}</FieldLabel>
            </Field>
          )}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="image-editor-size">{m.image_editor__max_edge()}</FieldLabel>
          <Select
            items={sizeItems}
            value={sizeValue}
            onValueChange={(value) => {
              if (value !== null) update({ maxEdge: value === 'original' ? null : Number(value) })
            }}
          >
            <SelectTrigger id="image-editor-size">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {sizeItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <Field orientation="horizontal" className="self-end sm:pb-2">
          <Checkbox
            id="image-editor-metadata"
            checked={settings.keepMetadata}
            onCheckedChange={(checked) => update({ keepMetadata: checked === true })}
          />
          <FieldLabel htmlFor="image-editor-metadata">{m.image_editor__keep_metadata()}</FieldLabel>
        </Field>
      </div>
    </FieldGroup>
  )

  const action = (
    <Button disabled={working} onClick={() => void save()}>
      {working ? <Spinner data-icon="inline-start" /> : <DownloadIcon data-icon="inline-start" />}
      {m.image_editor__download_size({ width: final.width, height: final.height })}
    </Button>
  )

  if (desktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{m.image_editor__export()}</DialogTitle>
          </DialogHeader>
          {body}
          <DialogFooter>{action}</DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>{m.image_editor__export()}</DrawerTitle>
        </DrawerHeader>
        <div className="overflow-y-auto px-4">{body}</div>
        <DrawerFooter>{action}</DrawerFooter>
      </DrawerContent>
    </Drawer>
  )
}

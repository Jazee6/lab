import { useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { OUTPUT_FORMATS, type OutputFormat } from '@/shared/image/formats'
import {
  EDGE_LIMITS,
  MAX_EDGES,
  type Preset,
  presetQuality,
  PRESETS,
  type Settings,
} from '@/shared/image/settings'
import { Checkbox } from '@/shared/ui/checkbox'
import { Field, FieldGroup, FieldLabel } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui/select'
import { Slider } from '@/shared/ui/slider'
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group'

export const FORMAT_LABEL: Record<OutputFormat, string> = {
  jpeg: 'JPEG',
  png: 'PNG',
  webp: 'WebP',
  avif: 'AVIF',
  jxl: 'JPEG XL',
}

const PRESET_LABEL: Record<Preset | 'custom', () => string> = {
  balanced: m.image_compressor__preset_balanced,
  high: m.image_compressor__preset_high,
  small: m.image_compressor__preset_small,
  custom: m.image_compressor__preset_custom,
}

type SizeChoice = 'original' | 'custom' | `${(typeof MAX_EDGES)[number]}`

const isListed = (maxEdge: number | null) =>
  maxEdge === null || (MAX_EDGES as readonly number[]).includes(maxEdge)

const CUSTOM_EDGE_START = 2048

/** Format, compression, size limit and metadata, shared by every image in the list. */
export function SettingsPanel({
  settings,
  onChange,
}: {
  settings: Settings
  onChange: (patch: Partial<Settings>) => void
}) {
  const custom = settings.preset === 'custom'
  // Custom stays chosen even when its number matches a listed size.
  const [customSize, setCustomSize] = useState(() => !isListed(settings.maxEdge))
  const choice: SizeChoice =
    customSize || !isListed(settings.maxEdge)
      ? 'custom'
      : settings.maxEdge === null
        ? 'original'
        : (String(settings.maxEdge) as SizeChoice)
  const sizeItems = [
    { value: 'original', label: m.image_compressor__size_original() },
    ...MAX_EDGES.map((edge) => ({ value: String(edge), label: `${edge} px` })),
    { value: 'custom', label: m.image_compressor__size_custom() },
  ]
  // A lossless choice only exists for WebP, AVIF and JPEG XL.
  const losslessApplies = settings.format !== 'jpeg' && settings.format !== 'png'

  return (
    <FieldGroup>
      <Field>
        <FieldLabel id="image-compressor-format">{m.image_compressor__format()}</FieldLabel>
        <ToggleGroup
          variant="outline-solid"
          aria-labelledby="image-compressor-format"
          className="flex-wrap"
          value={[settings.format]}
          onValueChange={(v) => v[0] && onChange({ format: v[0] as Settings['format'] })}
        >
          <ToggleGroupItem value="original">
            {m.image_compressor__format_original()}
          </ToggleGroupItem>
          {OUTPUT_FORMATS.map((format) => (
            <ToggleGroupItem key={format} value={format}>
              {FORMAT_LABEL[format]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>
      <Field>
        <FieldLabel id="image-compressor-preset">{m.image_compressor__compression()}</FieldLabel>
        <ToggleGroup
          variant="outline-solid"
          aria-labelledby="image-compressor-preset"
          className="flex-wrap"
          value={[settings.preset]}
          onValueChange={(v) => {
            const preset = v[0] as Settings['preset'] | undefined
            if (!preset) return
            // Custom starts from what the current preset used, so nothing jumps.
            const format = settings.format === 'original' ? 'jpeg' : settings.format
            const from =
              settings.preset === 'custom' ? null : presetQuality(settings.preset, format)
            onChange(preset === 'custom' && from !== null ? { preset, quality: from } : { preset })
          }}
        >
          {[...PRESETS, 'custom' as const].map((preset) => (
            <ToggleGroupItem key={preset} value={preset}>
              {PRESET_LABEL[preset]()}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>
      {custom && (
        <div className="grid gap-4 @md/field-group:grid-cols-2">
          <Field>
            <div className="flex items-center justify-between gap-3">
              <FieldLabel id="image-compressor-quality">{m.image_compressor__quality()}</FieldLabel>
              <span className="text-muted-foreground text-sm tabular-nums">
                {settings.lossless && losslessApplies ? '—' : settings.quality}
              </span>
            </div>
            <Slider
              aria-labelledby="image-compressor-quality"
              min={1}
              max={100}
              step={1}
              disabled={settings.lossless && losslessApplies}
              value={[settings.quality]}
              onValueChange={(value) => {
                const next = Array.isArray(value) ? value[0] : value
                if (typeof next === 'number') onChange({ quality: next })
              }}
            />
          </Field>
          {losslessApplies && (
            <Field orientation="horizontal" className="self-end">
              <Checkbox
                id="image-compressor-lossless"
                checked={settings.lossless}
                onCheckedChange={(checked) => onChange({ lossless: checked === true })}
              />
              <FieldLabel htmlFor="image-compressor-lossless">
                {m.image_compressor__lossless()}
              </FieldLabel>
            </Field>
          )}
        </div>
      )}
      <div className="grid gap-4 @md/field-group:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="image-compressor-size">{m.image_compressor__max_edge()}</FieldLabel>
          <div className="flex gap-2">
            <Select
              items={sizeItems}
              value={choice}
              onValueChange={(value) => {
                if (value === null || value === choice) return
                setCustomSize(value === 'custom')
                if (value === 'original') onChange({ maxEdge: null })
                else if (value === 'custom')
                  onChange({ maxEdge: settings.maxEdge ?? CUSTOM_EDGE_START })
                else onChange({ maxEdge: Number(value) })
              }}
            >
              <SelectTrigger id="image-compressor-size" className="min-w-32 flex-1">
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
            {choice === 'custom' && settings.maxEdge !== null && (
              <Input
                key={settings.maxEdge}
                type="number"
                inputMode="numeric"
                aria-label={m.image_compressor__max_edge_px()}
                className="w-28"
                min={EDGE_LIMITS.min}
                max={EDGE_LIMITS.max}
                defaultValue={settings.maxEdge}
                onBlur={(e) => {
                  const value = Math.round(Number(e.target.value))
                  if (!Number.isFinite(value)) return
                  const clamped = Math.min(EDGE_LIMITS.max, Math.max(EDGE_LIMITS.min, value))
                  e.target.value = String(clamped)
                  if (clamped !== settings.maxEdge) onChange({ maxEdge: clamped })
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
              />
            )}
          </div>
        </Field>
        <Field orientation="horizontal" className="self-end @md/field-group:pb-2">
          <Checkbox
            id="image-compressor-metadata"
            checked={settings.keepMetadata}
            onCheckedChange={(checked) => onChange({ keepMetadata: checked === true })}
          />
          <FieldLabel htmlFor="image-compressor-metadata">
            {m.image_compressor__keep_metadata()}
          </FieldLabel>
        </Field>
      </div>
    </FieldGroup>
  )
}

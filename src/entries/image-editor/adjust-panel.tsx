import { RotateCcwIcon } from 'lucide-react'

import { m } from '@/paraglide/messages.js'
import { Button } from '@/shared/ui/button'
import { Field, FieldGroup, FieldLabel } from '@/shared/ui/field'
import { Slider } from '@/shared/ui/slider'
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group'

import {
  type AdjustmentName,
  ADJUSTMENTS,
  currentLook,
  isNeutral,
  type Look,
  LOOKS,
  lookValues,
  NEUTRAL,
  RANGE,
} from './adjustments'
import type { Editor } from './use-editor'

const LABEL: Record<AdjustmentName, () => string> = {
  exposure: m.image_editor__exposure,
  contrast: m.image_editor__contrast,
  highlights: m.image_editor__highlights,
  shadows: m.image_editor__shadows,
  temperature: m.image_editor__temperature,
  tint: m.image_editor__tint,
  saturation: m.image_editor__saturation,
  vibrance: m.image_editor__vibrance,
  sharpen: m.image_editor__sharpen,
  blur: m.image_editor__blur,
  vignette: m.image_editor__vignette,
}

const LOOK_LABEL: Record<Look, () => string> = {
  mono: m.image_editor__look_mono,
  fade: m.image_editor__look_fade,
  warm: m.image_editor__look_warm,
  cool: m.image_editor__look_cool,
  film: m.image_editor__look_film,
}

/** Looks, then one slider per Adjustment. */
export function AdjustPanel({ editor }: { editor: Editor }) {
  const adjustments = editor.edit.adjustments
  const look = currentLook(adjustments)
  const set = (name: AdjustmentName, value: number) =>
    editor.update(
      (e) => ({ ...e, adjustments: { ...e.adjustments, [name]: value } }),
      `adjust:${name}`,
    )

  return (
    <FieldGroup>
      <Field>
        <FieldLabel id="image-editor-look">{m.image_editor__look()}</FieldLabel>
        <ToggleGroup
          variant="outline-solid"
          size="sm"
          className="flex-wrap"
          aria-labelledby="image-editor-look"
          value={look ? [look] : []}
          onValueChange={(v) => {
            const next = v[0] as Look | undefined
            editor.update((e) => ({ ...e, adjustments: next ? lookValues(next) : NEUTRAL }))
          }}
        >
          {LOOKS.map((id) => (
            <ToggleGroupItem key={id} value={id}>
              {LOOK_LABEL[id]()}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>
      {ADJUSTMENTS.map((name) => (
        <Field key={name}>
          <div className="flex items-center justify-between gap-3">
            <FieldLabel id={`image-editor-${name}`}>{LABEL[name]()}</FieldLabel>
            <span className="text-muted-foreground text-sm tabular-nums">{adjustments[name]}</span>
          </div>
          <Slider
            aria-labelledby={`image-editor-${name}`}
            min={RANGE[name].min}
            max={RANGE[name].max}
            origin={RANGE[name].min < 0 ? 0 : undefined}
            step={1}
            value={[adjustments[name]]}
            onValueChange={(value) => {
              const next = Array.isArray(value) ? value[0] : value
              if (typeof next === 'number') set(name, next)
            }}
            onValueCommitted={() => editor.seal()}
          />
        </Field>
      ))}
      <Button
        variant="outline"
        className="self-start"
        disabled={isNeutral(adjustments)}
        onClick={() => editor.update((e) => ({ ...e, adjustments: NEUTRAL }))}
      >
        <RotateCcwIcon data-icon="inline-start" />
        {m.image_editor__reset()}
      </Button>
    </FieldGroup>
  )
}

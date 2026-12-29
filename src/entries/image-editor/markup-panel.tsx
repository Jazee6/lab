import {
  ArrowUpRightIcon,
  CircleIcon,
  GridIcon,
  MousePointer2Icon,
  PenLineIcon,
  SquareIcon,
  Trash2Icon,
  TypeIcon,
} from 'lucide-react'
import type { Ref } from 'react'

import { m } from '@/paraglide/messages.js'
import { Button } from '@/shared/ui/button'
import { Checkbox } from '@/shared/ui/checkbox'
import { Field, FieldGroup, FieldLabel, FieldSeparator } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'
import { Slider } from '@/shared/ui/slider'
import { Textarea } from '@/shared/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group'

import { type Annotation, type Color, COLORS, type Selection, SIZES, type StrokeSize } from './edit'
import { Tip } from './tip'
import type { Editor } from './use-editor'
import type { Style, Tool } from './viewport'

const TOOLS: { tool: Tool; icon: typeof TypeIcon; label: () => string }[] = [
  { tool: 'select', icon: MousePointer2Icon, label: m.image_editor__tool_select },
  { tool: 'text', icon: TypeIcon, label: m.image_editor__tool_text },
  { tool: 'arrow', icon: ArrowUpRightIcon, label: m.image_editor__tool_arrow },
  { tool: 'rect', icon: SquareIcon, label: m.image_editor__tool_rect },
  { tool: 'ellipse', icon: CircleIcon, label: m.image_editor__tool_ellipse },
  { tool: 'pen', icon: PenLineIcon, label: m.image_editor__tool_pen },
  { tool: 'redact', icon: GridIcon, label: m.image_editor__tool_redact },
]

const SIZE_LABEL: Record<StrokeSize, () => string> = {
  small: m.image_editor__size_small,
  medium: m.image_editor__size_medium,
  large: m.image_editor__size_large,
}

const DEFAULT_WATERMARK_OPACITY = 30

function Swatches({
  label,
  value,
  onChange,
}: {
  label: string
  value: Color
  onChange: (color: Color) => void
}) {
  return (
    <ToggleGroup
      size="sm"
      className="flex-wrap"
      aria-label={label}
      value={[value]}
      onValueChange={(v) => v[0] && onChange(v[0] as Color)}
    >
      {COLORS.map((color) => (
        <ToggleGroupItem key={color} value={color} aria-label={color} className="px-1.5">
          <span
            aria-hidden
            className="ring-border size-5 rounded-full ring-1"
            // A swatch shows the colour it applies.
            style={{ background: color }}
          />
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

function Sizes({
  label,
  value,
  onChange,
}: {
  label: string
  value: StrokeSize
  onChange: (size: StrokeSize) => void
}) {
  return (
    <ToggleGroup
      variant="outline-solid"
      size="sm"
      aria-label={label}
      value={[value]}
      onValueChange={(v) => v[0] && onChange(v[0] as StrokeSize)}
    >
      {SIZES.map((size) => (
        <ToggleGroupItem key={size} value={size}>
          {SIZE_LABEL[size]()}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

/** Tools for Annotations and Redactions, the selected one's settings, and the Watermark. */
export function MarkupPanel({
  editor,
  tool,
  onToolChange,
  style,
  onStyleChange,
  selection,
  onSelect,
  textRef,
}: {
  editor: Editor
  tool: Tool
  onToolChange: (tool: Tool) => void
  style: Style
  onStyleChange: (style: Style) => void
  selection: Selection | null
  onSelect: (selection: Selection | null) => void
  textRef: Ref<HTMLTextAreaElement>
}) {
  const { edit } = editor
  const annotation =
    selection?.type === 'annotation'
      ? edit.annotations.find((a) => a.id === selection.id)
      : undefined
  const redaction =
    selection?.type === 'redaction' ? edit.redactions.find((r) => r.id === selection.id) : undefined
  const watermark = edit.watermark

  const updateSelected = (patch: Partial<Annotation>, key?: string) => {
    if (!annotation) return
    editor.update(
      (e) => ({
        ...e,
        annotations: e.annotations.map((a) =>
          a.id === annotation.id ? ({ ...a, ...patch } as Annotation) : a,
        ),
      }),
      key,
    )
  }
  const setStyle = (patch: Partial<Style>) => {
    onStyleChange({ ...style, ...patch })
    if (annotation && (patch.color || patch.size)) {
      updateSelected({
        ...(patch.color && { color: patch.color }),
        ...(patch.size && { size: patch.size }),
      })
    }
    if (redaction && patch.redaction) {
      editor.update((e) => ({
        ...e,
        redactions: e.redactions.map((r) =>
          r.id === redaction.id ? { ...r, style: patch.redaction! } : r,
        ),
      }))
    }
  }
  const remove = () => {
    if (!selection) return
    editor.update((e) =>
      selection.type === 'annotation'
        ? { ...e, annotations: e.annotations.filter((a) => a.id !== selection.id) }
        : { ...e, redactions: e.redactions.filter((r) => r.id !== selection.id) },
    )
    onSelect(null)
  }
  const shownColor = annotation?.color ?? style.color
  const shownSize = annotation?.size ?? style.size
  const showsRedaction = tool === 'redact' || redaction !== undefined
  const showsStroke = !showsRedaction && (tool !== 'select' || annotation !== undefined)

  return (
    <FieldGroup>
      <Field>
        <FieldLabel id="image-editor-tool">{m.image_editor__tool()}</FieldLabel>
        <ToggleGroup
          variant="outline-solid"
          className="grid w-full grid-cols-7"
          aria-labelledby="image-editor-tool"
          value={[tool]}
          onValueChange={(v) => v[0] && onToolChange(v[0] as Tool)}
        >
          {TOOLS.map(({ tool: id, icon: Icon, label }) => (
            <Tip key={id} label={label()}>
              <ToggleGroupItem value={id} aria-label={label()} className="px-0">
                <Icon />
              </ToggleGroupItem>
            </Tip>
          ))}
        </ToggleGroup>
      </Field>
      {showsStroke && (
        <>
          <Field>
            <FieldLabel>{m.image_editor__color()}</FieldLabel>
            <Swatches
              label={m.image_editor__color()}
              value={shownColor}
              onChange={(color) => setStyle({ color })}
            />
          </Field>
          <Field>
            <FieldLabel>{m.image_editor__size()}</FieldLabel>
            <Sizes
              label={m.image_editor__size()}
              value={shownSize}
              onChange={(size) => setStyle({ size })}
            />
          </Field>
        </>
      )}
      {showsRedaction && (
        <Field>
          <FieldLabel id="image-editor-redaction">{m.image_editor__redaction_style()}</FieldLabel>
          <ToggleGroup
            variant="outline-solid"
            size="sm"
            aria-labelledby="image-editor-redaction"
            value={[redaction?.style ?? style.redaction]}
            onValueChange={(v) => v[0] && setStyle({ redaction: v[0] as Style['redaction'] })}
          >
            <ToggleGroupItem value="mosaic">{m.image_editor__redaction_mosaic()}</ToggleGroupItem>
            <ToggleGroupItem value="blur">{m.image_editor__redaction_blur()}</ToggleGroupItem>
          </ToggleGroup>
        </Field>
      )}
      {annotation?.kind === 'text' && (
        <Field>
          <FieldLabel htmlFor="image-editor-text">{m.image_editor__text()}</FieldLabel>
          <Textarea
            id="image-editor-text"
            ref={textRef}
            rows={2}
            value={annotation.text}
            onChange={(e) => updateSelected({ text: e.target.value }, `text:${annotation.id}`)}
            onBlur={() => editor.seal()}
          />
        </Field>
      )}
      {selection && (
        <Button variant="outline" className="self-start" onClick={remove}>
          <Trash2Icon data-icon="inline-start" />
          {m.image_editor__delete()}
        </Button>
      )}
      <FieldSeparator />
      <Field orientation="horizontal">
        <Checkbox
          id="image-editor-watermark"
          checked={watermark !== null}
          onCheckedChange={(checked) =>
            editor.update((e) => ({
              ...e,
              watermark: checked
                ? {
                    text: m.image_editor__watermark_placeholder(),
                    color: '#ffffff',
                    size: 'medium',
                    opacity: DEFAULT_WATERMARK_OPACITY,
                  }
                : null,
            }))
          }
        />
        <FieldLabel htmlFor="image-editor-watermark">{m.image_editor__watermark()}</FieldLabel>
      </Field>
      {watermark && (
        <>
          <Input
            aria-label={m.image_editor__watermark_text()}
            value={watermark.text}
            onChange={(e) =>
              editor.update(
                (ed) => ({
                  ...ed,
                  watermark: ed.watermark && { ...ed.watermark, text: e.target.value },
                }),
                'watermark:text',
              )
            }
            onBlur={() => editor.seal()}
          />
          <Swatches
            label={m.image_editor__watermark_color()}
            value={watermark.color}
            onChange={(color) =>
              editor.update((e) => ({ ...e, watermark: e.watermark && { ...e.watermark, color } }))
            }
          />
          <Sizes
            label={m.image_editor__watermark_size()}
            value={watermark.size}
            onChange={(size) =>
              editor.update((e) => ({ ...e, watermark: e.watermark && { ...e.watermark, size } }))
            }
          />
          <Field>
            <div className="flex items-center justify-between gap-3">
              <FieldLabel id="image-editor-opacity">{m.image_editor__opacity()}</FieldLabel>
              <span className="text-muted-foreground text-sm tabular-nums">
                {watermark.opacity}%
              </span>
            </div>
            <Slider
              aria-labelledby="image-editor-opacity"
              min={5}
              max={100}
              step={1}
              value={[watermark.opacity]}
              onValueChange={(value) => {
                const next = Array.isArray(value) ? value[0] : value
                if (typeof next !== 'number') return
                editor.update(
                  (e) => ({ ...e, watermark: e.watermark && { ...e.watermark, opacity: next } }),
                  'watermark:opacity',
                )
              }}
              onValueCommitted={() => editor.seal()}
            />
          </Field>
        </>
      )}
    </FieldGroup>
  )
}

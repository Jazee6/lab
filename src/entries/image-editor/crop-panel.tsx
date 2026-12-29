import {
  RotateCcwIcon,
  RotateCcwSquareIcon,
  RotateCwSquareIcon,
  TrianglesCenterlineDashedHorizontalIcon,
  TrianglesCenterlineDashedVerticalIcon,
} from 'lucide-react'

import { m } from '@/paraglide/messages.js'
import { Button } from '@/shared/ui/button'
import { ButtonGroup } from '@/shared/ui/button-group'
import { Field, FieldGroup, FieldLabel } from '@/shared/ui/field'
import { Slider } from '@/shared/ui/slider'
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group'

import type { Edit } from './edit'
import {
  cropOf,
  flipHorizontal,
  frameSize,
  type Geometry,
  IDENTITY_GEOMETRY,
  MAX_ANGLE,
  rotateClockwise,
  type Size,
  straighten,
} from './geometry'
import { Tip } from './tip'
import type { Editor } from './use-editor'

const RATIOS = [
  ['1:1', 1],
  ['4:3', 4 / 3],
  ['3:2', 3 / 2],
  ['16:9', 16 / 9],
] as const
type AspectChoice = 'free' | 'original' | (typeof RATIOS)[number][0]

const same = (a: number, b: number) => Math.abs(a - b) < 1e-6

function choiceOf(g: Geometry, source: Size): AspectChoice {
  if (g.aspect === null) return 'free'
  const frame = frameSize(source, g.turns)
  if (same(g.aspect, frame.width / frame.height)) return 'original'
  const found = RATIOS.find(([, r]) => same(g.aspect!, r) || same(g.aspect!, 1 / r))
  return found ? found[0] : 'free'
}

const turned = (g: Geometry, source: Size, times: number) => {
  let next = g
  for (let i = 0; i < times; i++) next = rotateClockwise(next, source)
  return next
}

/** Turning, mirroring, straightening and the crop's shape. */
export function CropPanel({ editor, source }: { editor: Editor; source: Size }) {
  const g = editor.edit.geometry
  const setGeometry = (next: (g: Geometry) => Geometry, key?: string) =>
    editor.update((e: Edit) => ({ ...e, geometry: next(e.geometry) }), key)
  const choice = choiceOf(g, source)

  const choose = (value: AspectChoice) => {
    setGeometry((current) => {
      const frame = frameSize(source, current.turns)
      if (value === 'free') return { ...current, aspect: null }
      if (value === 'original')
        return { ...current, aspect: frame.width / frame.height, crop: null }
      const ratio = RATIOS.find(([id]) => id === value)![1]
      // A ratio follows the crop's current orientation: 4:3 on a tall crop means 3:4.
      const crop = cropOf(current, source)
      return { ...current, aspect: crop.width >= crop.height ? ratio : 1 / ratio, crop: null }
    })
  }

  const transforms = [
    {
      label: m.image_editor__rotate_left(),
      icon: RotateCcwSquareIcon,
      run: (x: Geometry) => turned(x, source, 3),
    },
    {
      label: m.image_editor__rotate_right(),
      icon: RotateCwSquareIcon,
      run: (x: Geometry) => turned(x, source, 1),
    },
    {
      label: m.image_editor__flip_horizontal(),
      // Mirrored across an upright axis.
      icon: TrianglesCenterlineDashedVerticalIcon,
      run: (x: Geometry) => flipHorizontal(x, source),
    },
    {
      label: m.image_editor__flip_vertical(),
      icon: TrianglesCenterlineDashedHorizontalIcon,
      // Mirroring top to bottom is mirroring left to right and turning half way round.
      run: (x: Geometry) => turned(flipHorizontal(x, source), source, 2),
    },
  ]

  return (
    <FieldGroup>
      <Field>
        <FieldLabel id="image-editor-aspect">{m.image_editor__aspect()}</FieldLabel>
        <ToggleGroup
          variant="outline-solid"
          size="sm"
          className="flex-wrap"
          aria-labelledby="image-editor-aspect"
          value={[choice]}
          onValueChange={(v) => v[0] && choose(v[0] as AspectChoice)}
        >
          <ToggleGroupItem value="free">{m.image_editor__aspect_free()}</ToggleGroupItem>
          <ToggleGroupItem value="original">{m.image_editor__aspect_original()}</ToggleGroupItem>
          {RATIOS.map(([id]) => (
            <ToggleGroupItem key={id} value={id}>
              {id}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>
      <Field>
        <FieldLabel id="image-editor-orientation">{m.image_editor__orientation()}</FieldLabel>
        <ButtonGroup aria-labelledby="image-editor-orientation">
          {transforms.map(({ label, icon: Icon, run }) => (
            <Tip key={label} label={label}>
              <Button
                variant="outline"
                size="icon"
                aria-label={label}
                onClick={() => setGeometry(run)}
              >
                <Icon />
              </Button>
            </Tip>
          ))}
        </ButtonGroup>
      </Field>
      <Field>
        <div className="flex items-center justify-between gap-3">
          <FieldLabel id="image-editor-straighten">{m.image_editor__straighten()}</FieldLabel>
          <span className="text-muted-foreground text-sm tabular-nums">{g.angle.toFixed(1)}°</span>
        </div>
        <Slider
          aria-labelledby="image-editor-straighten"
          min={-MAX_ANGLE}
          max={MAX_ANGLE}
          origin={0}
          step={0.1}
          value={[g.angle]}
          onValueChange={(value) => {
            const next = Array.isArray(value) ? value[0] : value
            if (typeof next === 'number')
              setGeometry((x) => straighten(x, source, next), 'straighten')
          }}
          onValueCommitted={() => editor.seal()}
        />
      </Field>
      <Button
        variant="outline"
        className="self-start"
        disabled={g === IDENTITY_GEOMETRY}
        onClick={() => setGeometry(() => IDENTITY_GEOMETRY)}
      >
        <RotateCcwIcon data-icon="inline-start" />
        {m.image_editor__reset()}
      </Button>
    </FieldGroup>
  )
}

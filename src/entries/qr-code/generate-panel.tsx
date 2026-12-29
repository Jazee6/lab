import {
  CopyIcon,
  DownloadIcon,
  ImagePlusIcon,
  QrCodeIcon,
  TriangleAlertIcon,
  XIcon,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert'
import { Button } from '@/shared/ui/button'
import { ButtonGroup } from '@/shared/ui/button-group'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/shared/ui/empty'
import { Field, FieldGroup, FieldLabel, FieldSeparator } from '@/shared/ui/field'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/shared/ui/input-group'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui/select'
import { Slider } from '@/shared/ui/slider'
import { toast } from '@/shared/ui/toast'
import { ToggleGroup, ToggleGroupItem } from '@/shared/ui/toggle-group'

import { colorIssueLabel, kindLabel } from './labels'
import { encodePayload, type Payload, PAYLOAD_KINDS, type PayloadKind } from './payload'
import {
  buildModel,
  colorIssues,
  drawToCanvas,
  type Ecc,
  ECC_LEVELS,
  effectiveEcc,
  MAX_LOGO_RATIO,
  MIN_LOGO_RATIO,
  parseHex,
  type RenderOptions,
  toSvg,
} from './render'
import { loadScanner } from './scanner'
import { TemplateForm } from './template-form'

const SIZES = [256, 512, 1024, 2048]
const ECC_SHORT: Record<Ecc, string> = { low: 'L', medium: 'M', quartile: 'Q', high: 'H' }

type Logo = { dataUrl: string; image: HTMLImageElement }

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return debounced
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const canvasBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'),
  )

function readLogo(file: File): Promise<Logo> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('error', () => reject(reader.error))
    reader.addEventListener('load', () => {
      const dataUrl = String(reader.result)
      const image = new Image()
      image.addEventListener('load', () => resolve({ dataUrl, image }))
      image.addEventListener('error', () => reject(new Error('invalid image')))
      image.src = dataUrl
    })
    reader.readAsDataURL(file)
  })
}

function ColorField({
  id,
  label,
  value,
  onChange,
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
}) {
  const swatch = parseHex(value) ? value : '#000000'
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <InputGroup>
        <InputGroupAddon>
          <input
            type="color"
            aria-label={label}
            value={
              swatch.length === 4
                ? `#${swatch
                    .slice(1)
                    .split('')
                    .map((c) => c + c)
                    .join('')}`
                : swatch
            }
            onChange={(e) => onChange(e.target.value)}
            className="size-5 cursor-pointer rounded-sm border-0 bg-transparent p-0"
          />
        </InputGroupAddon>
        <InputGroupInput
          id={id}
          value={value}
          spellCheck={false}
          aria-invalid={!parseHex(value) || undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      </InputGroup>
    </Field>
  )
}

type Check = { state: 'idle' } | { state: 'ok' } | { state: 'unreadable' }

export function GeneratePanel() {
  const [kind, setKind] = useState<PayloadKind>('text')
  const [payload, setPayload] = useState<Payload | null>(null)
  const [ecc, setEcc] = useState<Ecc>('medium')
  const [size, setSize] = useState(512)
  const [margin, setMargin] = useState(4)
  const [foreground, setForeground] = useState('#000000')
  const [background, setBackground] = useState('#ffffff')
  const [logo, setLogo] = useState<Logo | null>(null)
  const [logoPercent, setLogoPercent] = useState(22)
  const [check, setCheck] = useState<Check>({ state: 'idle' })
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const logoInputRef = useRef<HTMLInputElement>(null)

  const onPayload = useCallback((p: Payload | null) => setPayload(p), [])
  const text = useDebounced(payload ? encodePayload(payload) : '', 150)
  const logoRatio = logo ? logoPercent / 100 : null
  const options: RenderOptions = { ecc, margin, size, foreground, background, logoRatio }
  const built = useMemo(
    () => buildModel(text, { ecc, margin, logoRatio }),
    [text, ecc, margin, logoRatio],
  )
  const issues = colorIssues(foreground, background)
  const invalidColor = issues.includes('invalid_color')

  useEffect(() => {
    const canvas = canvasRef.current
    if (!built.ok || !canvas || invalidColor) return
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return
    drawToCanvas(
      ctx,
      built.model,
      { ecc, margin, size, foreground, background, logoRatio },
      logo?.image ?? null,
    )
    let cancelled = false
    setCheck({ state: 'idle' })
    const image = ctx.getImageData(0, 0, size, size)
    loadScanner()
      .then((s) => s.verifyImage(image, text))
      .then((ok) => !cancelled && setCheck({ state: ok ? 'ok' : 'unreadable' }))
      .catch(() => !cancelled && setCheck({ state: 'idle' }))
    return () => {
      cancelled = true
    }
  }, [built, ecc, margin, size, foreground, background, logoRatio, logo, text, invalidColor])

  const ready = built.ok && !invalidColor
  const warnings = [
    ...(check.state === 'unreadable' ? [m.qr_code__check_unreadable()] : []),
    ...issues.map((i) => colorIssueLabel[i]()),
  ]

  async function copyImage() {
    const canvas = canvasRef.current
    if (!canvas) return
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': canvasBlob(canvas) })])
      toast.add({ title: m.qr_code__copied(), type: 'success' })
    } catch {
      toast.add({ title: m.qr_code__copy_failed(), type: 'error' })
    }
  }

  async function downloadPng() {
    if (canvasRef.current) download(await canvasBlob(canvasRef.current), 'qr-code.png')
  }

  function downloadSvg() {
    if (!built.ok) return
    const svg = toSvg(built.model, options, logo?.dataUrl ?? null)
    download(new Blob([svg], { type: 'image/svg+xml' }), 'qr-code.svg')
  }

  async function chooseLogo(file: File | undefined) {
    if (!file) return
    try {
      setLogo(await readLogo(file))
    } catch {
      toast.add({ title: m.qr_code__decode_failed(), type: 'error' })
    }
  }

  return (
    <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_20rem]">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="qr-kind">{m.qr_code__template()}</FieldLabel>
          <Select
            items={PAYLOAD_KINDS.map((k) => ({ value: k, label: kindLabel[k]() }))}
            value={kind}
            onValueChange={(k) => {
              if (k === null) return
              setPayload(null)
              setKind(k as PayloadKind)
            }}
          >
            <SelectTrigger id="qr-kind" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {PAYLOAD_KINDS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {kindLabel[k]()}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <TemplateForm key={kind} kind={kind} onPayload={onPayload} />
        <FieldSeparator />
        <Field>
          <FieldLabel>{m.qr_code__ecc()}</FieldLabel>
          <ToggleGroup
            variant="outline-solid"
            value={[effectiveEcc(ecc, logoRatio)]}
            disabled={logo !== null}
            onValueChange={(v) => v[0] && setEcc(v[0] as Ecc)}
          >
            {ECC_LEVELS.map((level) => (
              <ToggleGroupItem key={level} value={level}>
                {ECC_SHORT[level]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="qr-size">{m.qr_code__size()}</FieldLabel>
            <Select
              items={SIZES.map((s) => ({ value: String(s), label: `${s} px` }))}
              value={String(size)}
              onValueChange={(s) => s !== null && setSize(Number(s))}
            >
              <SelectTrigger id="qr-size" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {SIZES.map((s) => (
                    <SelectItem key={s} value={String(s)}>
                      {s} px
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <div className="flex items-center justify-between gap-3">
              <FieldLabel>{m.qr_code__margin()}</FieldLabel>
              <span className="text-muted-foreground text-sm leading-snug tabular-nums">
                {margin}
              </span>
            </div>
            {/* As tall as the select beside it, so the two line up. */}
            <div className="flex h-9 items-center">
              <Slider
                min={0}
                max={8}
                value={[margin]}
                aria-label={m.qr_code__margin()}
                onValueChange={(v) => setMargin(Array.isArray(v) ? (v[0] ?? 0) : v)}
              />
            </div>
          </Field>
          <ColorField
            id="qr-fg"
            label={m.qr_code__foreground()}
            value={foreground}
            onChange={setForeground}
          />
          <ColorField
            id="qr-bg"
            label={m.qr_code__background()}
            value={background}
            onChange={setBackground}
          />
        </div>
        <Field>
          <FieldLabel>{m.qr_code__logo()}</FieldLabel>
          <input
            ref={logoInputRef}
            type="file"
            accept="image/*"
            aria-label={m.qr_code__logo_choose()}
            hidden
            onChange={(e) => {
              void chooseLogo(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          {logo ? (
            <div className="flex items-center gap-4">
              <img src={logo.dataUrl} alt="" className="size-10 rounded-md object-contain" />
              <Slider
                min={Math.round(MIN_LOGO_RATIO * 100)}
                max={Math.floor(MAX_LOGO_RATIO * 100)}
                value={[logoPercent]}
                aria-label={m.qr_code__logo_size()}
                onValueChange={(v) => setLogoPercent(Array.isArray(v) ? (v[0] ?? 22) : v)}
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={m.qr_code__logo_remove()}
                onClick={() => setLogo(null)}
              >
                <XIcon />
              </Button>
            </div>
          ) : (
            <Button
              variant="outline"
              className="self-start"
              onClick={() => logoInputRef.current?.click()}
            >
              <ImagePlusIcon data-icon="inline-start" />
              {m.qr_code__logo_choose()}
            </Button>
          )}
        </Field>
      </FieldGroup>

      <div className="order-first mx-auto flex w-full max-w-72 flex-col gap-4 md:sticky md:top-20 md:order-none md:max-w-none md:self-start">
        {!built.ok && built.error === 'too_long' ? (
          <Empty className="aspect-square border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <TriangleAlertIcon />
              </EmptyMedia>
              <EmptyTitle>{m.qr_code__too_long_title()}</EmptyTitle>
              <EmptyDescription>{m.qr_code__too_long_description()}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : !ready ? (
          <Empty className="aspect-square border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <QrCodeIcon />
              </EmptyMedia>
              <EmptyDescription>{m.qr_code__preview_empty()}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}
        <canvas
          ref={canvasRef}
          hidden={!ready}
          className="aspect-square w-full rounded-xl border"
          aria-label={kindLabel[kind]()}
        />
        {ready && warnings.length > 0 && (
          <Alert>
            <TriangleAlertIcon />
            <AlertTitle>{m.qr_code__check_title()}</AlertTitle>
            <AlertDescription>
              {warnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
            </AlertDescription>
          </Alert>
        )}
        <ButtonGroup className="w-full">
          <Button
            variant="outline"
            className="flex-1"
            disabled={!ready}
            onClick={() => void downloadPng()}
          >
            <DownloadIcon data-icon="inline-start" />
            {m.qr_code__download_png()}
          </Button>
          <Button variant="outline" className="flex-1" disabled={!ready} onClick={downloadSvg}>
            <DownloadIcon data-icon="inline-start" />
            {m.qr_code__download_svg()}
          </Button>
          <Button
            variant="outline"
            className="flex-1"
            disabled={!ready}
            onClick={() => void copyImage()}
          >
            <CopyIcon data-icon="inline-start" />
            {m.qr_code__copy_image()}
          </Button>
        </ButtonGroup>
      </div>
    </div>
  )
}

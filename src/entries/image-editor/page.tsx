import {
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  ImagePlusIcon,
  ImageUpIcon,
  Redo2Icon,
  Undo2Icon,
} from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { EntryPage } from '@/shared/components/entry-page'
import { PageTitle } from '@/shared/components/page-title'
import { isImageFile } from '@/shared/image/formats'
import type { DecodeNote } from '@/shared/image/protocol'
import { entryIcons } from '@/shared/registry/icons'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/ui/alert-dialog'
import { Button } from '@/shared/ui/button'
import { ButtonGroup } from '@/shared/ui/button-group'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/shared/ui/empty'
import { Skeleton } from '@/shared/ui/skeleton'
import { Spinner } from '@/shared/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui/tabs'
import { toast } from '@/shared/ui/toast'

import { AdjustPanel } from './adjust-panel'
import { CropPanel } from './crop-panel'
import type { Selection } from './edit'
import entry from './entry'
import { ExportDialog } from './export-dialog'
import { outputSize } from './geometry'
import { MarkupPanel } from './markup-panel'
import { Tip } from './tip'
import { type Editor, useEditor } from './use-editor'
import { type Mode, type Style, type Tool, Viewport } from './viewport'

const ACCEPT = 'image/*,.heic,.heif,.jxl,.avif'

const NOTE: Record<DecodeNote, () => string> = {
  'first-frame': m.image_editor__note_first_frame,
  srgb: m.image_editor__note_opened_srgb,
  downscaled: m.image_editor__note_downscaled,
}

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !==
    null

export function ImageEditorPage() {
  const editor = useEditor()
  const { renderer, picture } = editor
  const locale = getLocale()
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)

  const load = async (file: File) => {
    const error = await editor.open(file)
    if (error) {
      toast.add({
        title:
          error === 'unsupported' ? m.image_editor__unsupported() : m.image_editor__open_failed(),
        type: 'error',
      })
    }
  }

  const openFile = useEffectEvent((files: Iterable<File>) => {
    const file = [...files].find(isImageFile)
    if (!file) {
      toast.add({ title: m.image_editor__no_image(), type: 'error' })
      return
    }
    if (editor.dirty) setPending(file)
    else void load(file)
  })

  // Pasting an image opens it; pasting text into a field still works as usual.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const data = e.clipboardData
      const images = [...(data?.files ?? [])].filter(isImageFile)
      if (!data || images.length === 0) return
      if (isEditable(e.target) && data.types.includes('text/plain')) return
      e.preventDefault()
      openFile(images)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [])

  // Unexported work is lost on leaving; the browser asks first.
  useEffect(() => {
    if (!editor.dirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [editor.dirty])

  // What changed on the way in is worth a word.
  useEffect(() => {
    if (!picture || picture.notes.length === 0) return
    toast.add({ title: picture.notes.map((note) => NOTE[note]()).join(' '), type: 'info' })
  }, [picture])

  const input = (
    <input
      ref={fileRef}
      type="file"
      accept={ACCEPT}
      hidden
      aria-label={m.image_editor__open()}
      onChange={(e) => {
        openFile(e.target.files ?? [])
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
        openFile(e.dataTransfer.files)
      }}
    >
      {input}
      {renderer === undefined ? (
        <>
          <PageTitle title={entry.title[locale]} icon={entryIcons[entry.icon]} />
          <Skeleton className="min-h-80 flex-1" />
        </>
      ) : renderer === null ? (
        <>
          <PageTitle title={entry.title[locale]} icon={entryIcons[entry.icon]} />
          <Empty className="min-h-80 border">
            <EmptyHeader>
              <EmptyTitle>{m.image_editor__no_webgpu_title()}</EmptyTitle>
              <EmptyDescription>{m.image_editor__no_webgpu_description()}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </>
      ) : picture ? (
        <Workspace editor={editor} onOpen={() => fileRef.current?.click()} dragging={dragging} />
      ) : (
        <>
          <PageTitle title={entry.title[locale]} icon={entryIcons[entry.icon]} />
          <Empty
            className={
              dragging ? 'border-primary min-h-80 border' : 'min-h-80 border border-dashed'
            }
          >
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ImageUpIcon />
              </EmptyMedia>
              <EmptyTitle>{m.image_editor__drop_title()}</EmptyTitle>
            </EmptyHeader>
            <EmptyContent>
              <Button disabled={editor.opening} onClick={() => fileRef.current?.click()}>
                {editor.opening ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <ImagePlusIcon data-icon="inline-start" />
                )}
                {m.image_editor__choose_image()}
              </Button>
            </EmptyContent>
          </Empty>
        </>
      )}
      <AlertDialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.image_editor__discard_title()}</AlertDialogTitle>
            <AlertDialogDescription>{m.image_editor__discard_description()}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{m.image_editor__cancel()}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const file = pending
                setPending(null)
                if (file) void load(file)
              }}
            >
              {m.image_editor__discard()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </EntryPage>
  )
}

function Workspace({
  editor,
  onOpen,
  dragging,
}: {
  editor: Editor
  onOpen: () => void
  dragging: boolean
}) {
  const renderer = editor.renderer!
  const picture = editor.picture!
  const locale = getLocale()
  const [mode, setMode] = useState<Mode>('adjust')
  const [tool, setTool] = useState<Tool>('select')
  const [style, setStyle] = useState<Style>({
    color: '#ef4444',
    size: 'medium',
    redaction: 'mosaic',
  })
  const [selection, setSelection] = useState<Selection | null>(null)
  const [comparing, setComparing] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [copying, setCopying] = useState(false)
  const textRef = useRef<HTMLTextAreaElement>(null)

  // A new picture starts with nothing selected.
  const [shown, setShown] = useState(picture)
  if (shown !== picture) {
    setShown(picture)
    setSelection(null)
  }
  // A selection that was undone away goes too.
  const exists =
    selection === null ||
    (selection.type === 'annotation'
      ? editor.edit.annotations.some((a) => a.id === selection.id)
      : editor.edit.redactions.some((r) => r.id === selection.id))
  if (!exists) setSelection(null)

  const removeSelected = useEffectEvent(() => {
    if (!selection) return
    editor.update((e) =>
      selection.type === 'annotation'
        ? { ...e, annotations: e.annotations.filter((a) => a.id !== selection.id) }
        : { ...e, redactions: e.redactions.filter((r) => r.id !== selection.id) },
    )
    setSelection(null)
  })
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (isEditable(e.target)) return
    const mod = e.metaKey || e.ctrlKey
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      if (e.shiftKey) editor.redo()
      else editor.undo()
    } else if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault()
      editor.redo()
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selection) {
      e.preventDefault()
      removeSelected()
    } else if (e.key === 'Escape') {
      setSelection(null)
    }
  })
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e)
    document.addEventListener('keydown', listener)
    return () => document.removeEventListener('keydown', listener)
  }, [])

  async function copy() {
    setCopying(true)
    try {
      // Safari wants the ClipboardItem made inside the click, with the PNG still on its way.
      const png = editor.renderPng().then((result) => {
        if (!result) throw new Error('No result')
        return result.blob
      })
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
      toast.add({ title: m.image_editor__copied(), type: 'success' })
    } catch {
      toast.add({ title: m.image_editor__copy_failed(), type: 'error' })
    } finally {
      setCopying(false)
    }
  }

  const output = outputSize(editor.edit.geometry, picture.size)
  const compare = {
    onPointerDown: () => setComparing(true),
    onPointerUp: () => setComparing(false),
    onPointerLeave: () => setComparing(false),
    onPointerCancel: () => setComparing(false),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') setComparing(true)
    },
    onKeyUp: () => setComparing(false),
    onBlur: () => setComparing(false),
  }

  return (
    <>
      <PageTitle
        title={entry.title[locale]}
        icon={entryIcons[entry.icon]}
        action={
          <div className="flex gap-2">
            <Tip label={m.image_editor__open()}>
              <Button
                variant="outline"
                size="icon"
                aria-label={m.image_editor__open()}
                onClick={onOpen}
              >
                <ImagePlusIcon />
              </Button>
            </Tip>
            <Tip label={m.image_editor__copy()}>
              <Button
                variant="outline"
                size="icon"
                aria-label={m.image_editor__copy()}
                disabled={copying}
                onClick={() => void copy()}
              >
                {copying ? <Spinner /> : <CopyIcon />}
              </Button>
            </Tip>
            <Button onClick={() => setExporting(true)}>
              <DownloadIcon data-icon="inline-start" />
              {m.image_editor__export()}
            </Button>
          </div>
        }
      />
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_19rem]">
        {/* Stacked, the canvas stays in view while the panel scrolls, unless the screen is too short for both. */}
        <div className="bg-background flex min-w-0 flex-col gap-3 max-lg:z-10 max-lg:pb-2 max-lg:[@media(min-height:40rem)]:sticky max-lg:[@media(min-height:40rem)]:top-15">
          <div className="flex items-center gap-2">
            <ButtonGroup>
              <Tip label={m.image_editor__undo()}>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={m.image_editor__undo()}
                  disabled={!editor.canUndo}
                  onClick={editor.undo}
                >
                  <Undo2Icon />
                </Button>
              </Tip>
              <Tip label={m.image_editor__redo()}>
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={m.image_editor__redo()}
                  disabled={!editor.canRedo}
                  onClick={editor.redo}
                >
                  <Redo2Icon />
                </Button>
              </Tip>
            </ButtonGroup>
            <Button
              variant={comparing ? 'secondary' : 'outline'}
              className="touch-none select-none"
              {...compare}
            >
              <EyeIcon data-icon="inline-start" />
              {m.image_editor__hold_original()}
            </Button>
            <span className="text-muted-foreground ms-auto truncate text-sm tabular-nums">
              {output.width} × {output.height}
            </span>
          </div>
          <div className={dragging ? 'ring-primary rounded-2xl ring-2 ring-offset-4' : undefined}>
            <Viewport
              editor={editor}
              renderer={renderer}
              picture={picture}
              mode={mode}
              tool={tool}
              style={style}
              selection={selection}
              onSelect={setSelection}
              onTextCreated={() => {
                setTool('select')
                // The text field shows up with the new selection; then its placeholder is ready to type over.
                requestAnimationFrame(() => textRef.current?.select())
              }}
              comparing={comparing}
            />
          </div>
        </div>
        <Tabs
          value={mode}
          onValueChange={(value) => {
            setMode(value as Mode)
            setSelection(null)
          }}
          // The scrolling panel clips at its edges; a little padding keeps field borders and focus rings whole.
          className="lg:-mx-1 lg:max-h-[calc(100dvh-11.5rem)] lg:overflow-y-auto lg:px-1 lg:pb-1"
        >
          <TabsList className="w-full">
            <TabsTrigger value="crop">{m.image_editor__tab_crop()}</TabsTrigger>
            <TabsTrigger value="adjust">{m.image_editor__tab_adjust()}</TabsTrigger>
            <TabsTrigger value="markup">{m.image_editor__tab_markup()}</TabsTrigger>
          </TabsList>
          <TabsContent value="crop" className="pt-4">
            <CropPanel editor={editor} source={picture.size} />
          </TabsContent>
          <TabsContent value="adjust" className="pt-4">
            <AdjustPanel editor={editor} />
          </TabsContent>
          <TabsContent value="markup" className="pt-4">
            <MarkupPanel
              editor={editor}
              tool={tool}
              onToolChange={setTool}
              style={style}
              onStyleChange={setStyle}
              selection={selection}
              onSelect={setSelection}
              textRef={textRef}
            />
          </TabsContent>
        </Tabs>
      </div>
      <ExportDialog
        open={exporting}
        onOpenChange={setExporting}
        editor={editor}
        output={output}
        name={picture.name}
      />
    </>
  )
}

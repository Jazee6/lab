import { ExternalLinkIcon, HardDriveIcon, Trash2Icon } from 'lucide-react'
import { useEffect, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { useMediaQuery } from '@/shared/hooks/use-media-query'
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
import { Badge } from '@/shared/ui/badge'
import { Button } from '@/shared/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/shared/ui/dialog'
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerTrigger } from '@/shared/ui/drawer'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from '@/shared/ui/item'
import { Progress } from '@/shared/ui/progress'
import { toast } from '@/shared/ui/toast'

import { buildFor, type Model, modelsFor } from './models'
import { estimateQuota, formatBytes, type Quota } from './storage'
import { TASK_NAME } from './task-picker'
import { TASKS } from './tasks'

const INPUT_LABEL = { image: m.local_ai__input_image, audio: m.local_ai__input_audio }

/** What a Model takes in, beyond its size. */
function describe(model: Model): string {
  switch (model.task) {
    case 'chat':
      return [m.local_ai__input_text(), ...model.inputs.map((k) => INPUT_LABEL[k]())].join(' · ')
    case 'ocr':
      return model.runtime === 'pp-ocr' ? m.local_ai__output_boxes() : m.local_ai__output_document()
    case 'asr':
      return m.local_ai__output_languages({ count: model.languages.length })
    case 'tts':
      return [
        m.local_ai__output_languages({ count: model.languages.length }),
        m.local_ai__output_voices({ count: model.voices.length }),
      ].join(' · ')
    case 'image':
      return m.local_ai__output_image({ size: model.size })
  }
}

const GROUPS = TASKS.map((task) => ({ task, models: modelsFor(task) })).filter(
  (g) => g.models.length > 0,
)

/** Every Model, grouped by Task, with its size, inputs and license; downloaded ones can be deleted. Shows the storage they use. */
export function ModelsDialog({
  f16,
  cached,
  disabled,
  onRemove,
}: {
  f16: boolean
  cached: Record<string, boolean> | null
  disabled: boolean
  onRemove: (model: Model) => Promise<void>
}) {
  const desktop = useMediaQuery('(min-width: 48rem)')
  const [open, setOpen] = useState(false)
  const [quota, setQuota] = useState<Quota | null>(null)
  // Kept after the dialog closes, so its text doesn't change while it animates out.
  const [deleting, setDeleting] = useState<Model | null>(null)
  const [confirming, setConfirming] = useState(false)
  const locale = getLocale()

  useEffect(() => {
    if (open) void estimateQuota().then(setQuota)
  }, [open])

  async function remove(model: Model) {
    try {
      await onRemove(model)
      setQuota(await estimateQuota())
    } catch {
      toast.add({ title: m.local_ai__delete_failed(), type: 'error' })
    }
  }

  const body = (
    <div className="flex flex-col gap-4">
      {GROUPS.map(({ task, models }) => (
        <section key={task} className="flex flex-col gap-2">
          {GROUPS.length > 1 && (
            <h3 className="text-muted-foreground text-sm font-medium">{TASK_NAME[task]()}</h3>
          )}
          <ItemGroup>
            {models.map((model) => {
              const build = buildFor(model, f16)
              return (
                <Item key={model.id} variant="outline">
                  <ItemContent>
                    <ItemTitle>
                      {model.name}
                      {cached?.[model.id] && (
                        <Badge variant="secondary">{m.local_ai__downloaded()}</Badge>
                      )}
                    </ItemTitle>
                    <ItemDescription>
                      {[
                        build ? formatBytes(build.bytes, locale) : m.local_ai__needs_f16(),
                        describe(model),
                      ].join(' — ')}
                    </ItemDescription>
                    <a
                      href={model.license.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-muted-foreground hover:text-foreground flex w-fit items-center gap-1 text-xs underline-offset-4 hover:underline"
                    >
                      {model.license.name}
                      <ExternalLinkIcon aria-hidden className="size-3" />
                    </a>
                  </ItemContent>
                  {cached?.[model.id] && (
                    <ItemActions>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        disabled={disabled}
                        aria-label={m.local_ai__delete_model({ name: model.name })}
                        onClick={() => {
                          setDeleting(model)
                          setConfirming(true)
                        }}
                      >
                        <Trash2Icon />
                      </Button>
                    </ItemActions>
                  )}
                </Item>
              )
            })}
          </ItemGroup>
        </section>
      ))}
      {quota && quota.quota > 0 && (
        <div className="flex flex-col gap-2">
          <div className="text-muted-foreground flex justify-between gap-3 text-sm">
            <span>{m.local_ai__storage()}</span>
            <span>
              {m.local_ai__storage_used({
                used: formatBytes(quota.usage, locale),
                quota: formatBytes(quota.quota, locale),
              })}
            </span>
          </div>
          <Progress
            value={Math.min(100, Math.round((quota.usage / quota.quota) * 100))}
            aria-label={m.local_ai__storage()}
          />
        </div>
      )}
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.local_ai__delete_title()}</AlertDialogTitle>
            <AlertDialogDescription>
              {m.local_ai__delete_description({ name: deleting?.name ?? '' })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{m.conversation_cancel()}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (deleting) void remove(deleting)
                setConfirming(false)
              }}
            >
              {m.conversation_delete()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )

  const trigger = <Button variant="outline" size="icon" aria-label={m.local_ai__models()} />
  if (desktop) {
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger render={trigger}>
          <HardDriveIcon />
        </DialogTrigger>
        <DialogContent className="max-h-[calc(100dvh-4rem)] grid-rows-[auto_minmax(0,1fr)]">
          <DialogHeader>
            <DialogTitle>{m.local_ai__models()}</DialogTitle>
          </DialogHeader>
          <div className="-mx-6 overflow-y-auto px-6 pb-1">{body}</div>
        </DialogContent>
      </Dialog>
    )
  }
  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerTrigger render={trigger}>
        <HardDriveIcon />
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>{m.local_ai__models()}</DrawerTitle>
        </DrawerHeader>
        <div className="max-h-[70dvh] overflow-y-auto p-4">{body}</div>
      </DrawerContent>
    </Drawer>
  )
}

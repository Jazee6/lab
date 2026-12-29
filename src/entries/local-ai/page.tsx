import { useEffect, useState, useSyncExternalStore } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { EntryPage } from '@/shared/components/entry-page'
import { PageTitle } from '@/shared/components/page-title'
import { entryIcons } from '@/shared/registry/icons'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/shared/ui/empty'
import { Skeleton } from '@/shared/ui/skeleton'

import { Asr } from './asr'
import { Chat } from './chat'
import entry from './entry'
import { type Gpu, probeGpu } from './gpu'
import { ImageView } from './image'
import { Ocr } from './ocr'
import { TaskPicker } from './task-picker'
import type { Task } from './tasks'
import { Tts } from './tts'
import { useModels } from './use-model'

const subscribeNothing = () => () => {}

/** False while prerendering and hydrating, true after: WebGPU only exists in the browser. */
function useIsClient() {
  return useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  )
}

function useGpu(enabled: boolean) {
  const [gpu, setGpu] = useState<Gpu | undefined>(undefined)
  useEffect(() => {
    if (enabled) void probeGpu().then(setGpu)
  }, [enabled])
  return gpu
}

/** The Task views, sharing which Models are downloaded and the one on the GPU. */
function Workspace({
  f16,
  task,
  onTaskChange,
}: {
  f16: boolean
  task: Task
  onTaskChange: (task: Task) => void
}) {
  const models = useModels(f16)
  // Text a one-shot Task hands to the chat; cleared on any other switch.
  const [handoff, setHandoff] = useState<string | undefined>(undefined)
  const switchTask = (next: Task) => {
    setHandoff(undefined)
    onTaskChange(next)
  }
  const taskPicker = (disabled: boolean) => (
    <TaskPicker value={task} disabled={disabled || models.loading} onChange={switchTask} />
  )
  const sendToChat = (text: string) => {
    setHandoff(text)
    onTaskChange('chat')
  }
  switch (task) {
    case 'chat':
      return <Chat models={models} taskPicker={taskPicker} initialText={handoff} />
    case 'ocr':
      return <Ocr models={models} taskPicker={taskPicker} onSendToChat={sendToChat} />
    case 'asr':
      return <Asr models={models} taskPicker={taskPicker} onSendToChat={sendToChat} />
    case 'tts':
      return <Tts models={models} taskPicker={taskPicker} />
    case 'image':
      return <ImageView models={models} taskPicker={taskPicker} />
  }
}

export function LocalAiPage({
  task,
  onTaskChange,
}: {
  task: Task
  onTaskChange: (task: Task) => void
}) {
  const isClient = useIsClient()
  const gpu = useGpu(isClient)
  const title = <PageTitle title={entry.title[getLocale()]} icon={entryIcons[entry.icon]} />

  return (
    <EntryPage>
      {gpu ? (
        <Workspace f16={gpu.f16} task={task} onTaskChange={onTaskChange} />
      ) : gpu === null ? (
        <>
          {title}
          <Empty className="min-h-80 border">
            <EmptyHeader>
              <EmptyTitle>{m.local_ai__no_webgpu_title()}</EmptyTitle>
              <EmptyDescription>{m.local_ai__no_webgpu_description()}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </>
      ) : (
        <>
          {title}
          <Skeleton className="min-h-80 flex-1" />
        </>
      )}
    </EntryPage>
  )
}

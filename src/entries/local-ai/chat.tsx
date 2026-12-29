import { MessageSquareIcon } from 'lucide-react'
import { type ReactNode, useRef, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { ContextMeter } from '@/shared/ai/context-meter'
import { newConversation, type StoredAttachment, titleFrom } from '@/shared/ai/conversation'
import { ConversationList } from '@/shared/ai/conversation-list'
import { createConversationStore } from '@/shared/ai/conversation-store'
import { useConversations } from '@/shared/ai/use-conversations'
import { PageTitle } from '@/shared/components/page-title'
import { entryIcons } from '@/shared/registry/icons'
import { Alert, AlertAction, AlertDescription } from '@/shared/ui/alert'
import { Button } from '@/shared/ui/button'
import { ButtonGroup } from '@/shared/ui/button-group'
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerTrigger } from '@/shared/ui/drawer'
import { toast } from '@/shared/ui/toast'

import { decodeAudio } from './audio'
import { Composer } from './composer'
import {
  type LocalConversation,
  type LocalMessage,
  replyLimit,
  toChatMessages,
  unsupportedKinds,
} from './conversation'
import { engine, EngineError } from './engine'
import entry from './entry'
import { ModelGate } from './model-gate'
import { ModelPicker } from './model-picker'
import { findModel, modelsFor } from './models'
import { ModelsDialog } from './models-dialog'
import { splitReasoning } from './reasoning'
import { useSettings } from './settings'
import { SettingsDialog } from './settings-dialog'
import { type Pending, Thread } from './thread'
import { type Models, useModel } from './use-model'

// Named after the Entry's old slug; renaming the database would lose saved Conversations.
const store = createConversationStore<LocalConversation>('local-llm')

const KIND_LABEL = { image: m.local_ai__input_image, audio: m.local_ai__input_audio }

const CHAT_MODELS = modelsFor('chat')

/** The chat Task: the Conversations, the Model picker and the chat. Runs once WebGPU is known to work. */
export function Chat({
  models,
  taskPicker,
  initialText,
}: {
  models: Models
  taskPicker: (disabled: boolean) => ReactNode
  /** Text another Task handed over; it starts a new Conversation's draft. */
  initialText?: string
}) {
  const [settings, updateSettings] = useSettings()
  const model = findModel(settings.modelId, 'chat')!
  const { f16, cached } = models
  const { status, download, retry } = useModel(models, model)
  const { conversations, save, remove } = useConversations(store)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [draft, setDraft] = useState(() => newConversation<LocalMessage>(Date.now()))
  const active: LocalConversation = conversations?.find((c) => c.id === activeId) ?? draft
  const [pending, setPending] = useState<Pending | null>(null)
  const [usage, setUsage] = useState<{ used: number; window: number } | null>(null)
  const [tooLong, setTooLong] = useState(false)
  const [listOpen, setListOpen] = useState(false)
  const audio = useRef(new Map<string, Promise<Float32Array>>())
  const busy = pending !== null
  const ready = status.kind === 'ready'
  const missing = unsupportedKinds(active.messages, model)

  function decode(blob: Blob, id: string) {
    let samples = audio.current.get(id)
    if (!samples) {
      samples = decodeAudio(blob)
      audio.current.set(id, samples)
    }
    return samples
  }

  async function send(text: string, attachments: StoredAttachment[]) {
    const user: LocalMessage = { id: crypto.randomUUID(), role: 'user', text, attachments }
    let conversation: LocalConversation = {
      ...active,
      title: active.title || titleFrom(text || attachments[0]?.name || ''),
      messages: [...active.messages, user],
      updatedAt: Date.now(),
    }
    void save(conversation)
    setActiveId(conversation.id)
    setTooLong(false)
    const thinking = settings.thinking
    setPending({ reasoning: '', text: '', thinking, modelId: model.id })
    try {
      const chat = await toChatMessages(conversation.messages, model, decode)
      const result = await engine.generate(
        settings.systemPrompt,
        chat,
        {
          maxNewTokens: replyLimit(settings.maxNewTokens, model.contextBudget),
          temperature: settings.temperature,
          topP: settings.topP,
          topK: settings.topK,
          thinking,
          budget: model.contextBudget,
        },
        (raw) =>
          setPending({ ...splitReasoning(raw, model.thinking, thinking), modelId: model.id }),
      )
      const reply = splitReasoning(result.raw, model.thinking, thinking)
      conversation = {
        ...conversation,
        contextStart: result.start > 0 ? conversation.messages[result.start]?.id : undefined,
      }
      if (reply.text || reply.reasoning) {
        conversation = {
          ...conversation,
          messages: [
            ...conversation.messages,
            {
              id: crypto.randomUUID(),
              role: 'assistant',
              text: reply.text,
              attachments: [],
              modelId: model.id,
              ...(reply.reasoning && { reasoning: reply.reasoning }),
              ...(result.stats && { stats: result.stats }),
            },
          ],
        }
      }
      conversation = { ...conversation, updatedAt: Date.now() }
      void save(conversation)
      setUsage({
        used: result.promptTokens + (result.stats?.tokens ?? 0),
        window: model.contextBudget,
      })
    } catch (error) {
      if (error instanceof EngineError && error.code === 'too_long') setTooLong(true)
      else toast.add({ title: m.local_ai__run_failed(), type: 'error' })
    } finally {
      setPending(null)
    }
  }

  function select(id: string | null) {
    setActiveId(id)
    if (id === null) setDraft(newConversation<LocalMessage>(Date.now()))
    setUsage(null)
    setTooLong(false)
    setListOpen(false)
  }

  const list = (
    <ConversationList
      conversations={conversations}
      activeId={activeId}
      disabled={busy}
      onSelect={select}
      onNew={() => select(null)}
      onRename={(c, title) => void save({ ...c, title })}
      onDelete={(id) => {
        if (id === activeId) select(null)
        void remove(id)
      }}
    />
  )
  const empty = active.messages.length === 0 && !busy
  const gate = status.kind !== 'ready' && (
    <ModelGate
      model={model}
      f16={f16}
      status={status}
      compact={!empty}
      onDownload={download}
      onRetry={retry}
    />
  )

  return (
    <>
      <PageTitle
        title={entry.title[getLocale()]}
        icon={entryIcons[entry.icon]}
        action={taskPicker(busy)}
        extra={
          <ButtonGroup className="w-full">
            <ModelPicker
              models={CHAT_MODELS}
              value={model.id}
              f16={f16}
              cached={cached}
              disabled={busy || status.kind === 'loading'}
              onChange={(modelId) => {
                updateSettings({ modelId })
                setUsage(null)
                setTooLong(false)
              }}
            />
            <ModelsDialog
              f16={f16}
              cached={cached}
              disabled={busy || status.kind === 'loading'}
              onRemove={models.remove}
            />
          </ButtonGroup>
        }
      />
      <div className="grid h-[calc(100dvh-14.5rem)] min-h-[28rem] grid-rows-[minmax(0,1fr)] gap-6 sm:h-[calc(100dvh-11.5rem)] md:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="hidden min-h-0 md:flex md:flex-col">{list}</aside>
        <section className="flex min-h-0 flex-col gap-3">
          <div className="flex min-h-8 items-center gap-2">
            <Drawer open={listOpen} onOpenChange={setListOpen}>
              <DrawerTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon-sm"
                    className="md:hidden"
                    aria-label={m.conversation_list()}
                  />
                }
              >
                <MessageSquareIcon />
              </DrawerTrigger>
              <DrawerContent>
                <DrawerHeader>
                  <DrawerTitle>{m.conversation_list()}</DrawerTitle>
                </DrawerHeader>
                <div className="flex max-h-[60dvh] flex-col p-4">{list}</div>
              </DrawerContent>
            </Drawer>
            <h2 className="truncate font-medium">{active.title || m.conversation_new()}</h2>
          </div>
          {missing.length > 0 && (
            <Alert>
              <AlertDescription>
                {m.local_ai__inputs_dropped({
                  name: model.name,
                  kinds: missing.map((k) => KIND_LABEL[k]()).join(' / '),
                })}
              </AlertDescription>
            </Alert>
          )}
          {tooLong && (
            <Alert variant="destructive">
              <AlertDescription className="row-span-2 self-center">
                {m.local_ai__too_long()}
              </AlertDescription>
              <AlertAction align="center">
                <Button size="sm" variant="outline" onClick={() => select(null)}>
                  {m.conversation_new()}
                </Button>
              </AlertAction>
            </Alert>
          )}
          <div className="min-h-0 flex-1">
            {empty ? gate : <Thread conversation={active} pending={pending} />}
          </div>
          {!empty && gate}
          <Composer
            kinds={model.inputs}
            busy={busy}
            ready={ready}
            thinking={settings.thinking}
            onThinkingChange={(thinking) => updateSettings({ thinking })}
            tools={<SettingsDialog settings={settings} locked={busy} onChange={updateSettings} />}
            status={usage && <ContextMeter used={usage.used} window={usage.window} />}
            onSend={(text, attachments) => void send(text, attachments)}
            onStop={() => engine.stop()}
            initialText={initialText}
          />
        </section>
      </div>
    </>
  )
}

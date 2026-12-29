import { ArrowDownIcon, MessageSquareIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { BlobAudio, BlobImage } from '@/shared/ai/blob-media'
import { ContextMeter } from '@/shared/ai/context-meter'
import {
  type AttachmentKind,
  inputKinds,
  newConversation,
  type StoredAttachment,
  titleFrom,
} from '@/shared/ai/conversation'
import { ConversationList } from '@/shared/ai/conversation-list'
import { Markdown } from '@/shared/ai/markdown'
import { useConversations } from '@/shared/ai/use-conversations'
import { Alert, AlertAction, AlertDescription } from '@/shared/ui/alert'
import { Bubble, BubbleContent } from '@/shared/ui/bubble'
import { Button } from '@/shared/ui/button'
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerTrigger } from '@/shared/ui/drawer'
import { Message, MessageContent } from '@/shared/ui/message'
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@/shared/ui/message-scroller'
import { toast } from '@/shared/ui/toast'

import { checkLanguage, isSupported, useAvailability, useDownload } from './availability'
import { Composer } from './composer'
import {
  type Conversation,
  resolveValues,
  type StoredMessage,
  toInitialPrompts,
  toPromptMessage,
} from './conversation'
import { conversationStore } from './conversation-store'
import { LanguageFallbackAlert, type ModelLanguage, useModelLanguage } from './language'
import { ModelGate } from './model-gate'
import { PromptSettings } from './prompt-settings'
import { isAbort, readText } from './stream'
import { useSystemPrompt } from './system-prompt'

const textIO = (language: string) => ({
  expectedInputs: [{ type: 'text' as const, languages: [language] }],
  expectedOutputs: [{ type: 'text' as const, languages: [language] }],
})

export function PromptView({ onModelChange }: { onModelChange: () => void }) {
  const model = useModelLanguage('prompt')
  const language = model.language
  const availability = useAvailability(
    !isSupported('prompt')
      ? null
      : model.languages === null
        ? () => new Promise<Availability>(() => {})
        : language
          ? () => checkLanguage('prompt', language)
          : async () => 'unavailable',
    `prompt:${language ?? (model.languages === null ? '?' : '-')}`,
  )
  const { progress, failed, download } = useDownload(() => {
    availability.recheck()
    onModelChange()
  })

  return (
    <ModelGate
      capability="prompt"
      status={availability.status}
      progress={progress}
      failed={failed}
      onDownload={() =>
        language && download((monitor) => LanguageModel.create({ ...textIO(language), monitor }))
      }
    >
      {language && <Chat language={language} model={model} />}
    </ModelGate>
  )
}

type Live = {
  id: string
  language: string
  system: string
  kinds: AttachmentKind[]
  session: LanguageModel
}
type Problem = 'too_long' | 'overflow'

function Chat({ language, model }: { language: string; model: ModelLanguage }) {
  const { conversations, save, remove } = useConversations(conversationStore)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [draft, setDraft] = useState(() => newConversation<StoredMessage>(Date.now()))
  const active = conversations?.find((c) => c.id === activeId) ?? draft
  const [pending, setPending] = useState<string | null>(null)
  const [usage, setUsage] = useState<{ used: number; window: number } | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [kinds, setKinds] = useState<AttachmentKind[]>([])
  const [listOpen, setListOpen] = useState(false)
  const [systemPrompt, setSystemPrompt] = useSystemPrompt()
  const live = useRef<Live | null>(null)
  const abort = useRef<AbortController | null>(null)
  const busy = pending !== null

  // Which attachment kinds the model takes here; audio, for one, needs a GPU.
  useEffect(() => {
    let alive = true
    const probe = (kind: AttachmentKind) =>
      LanguageModel.availability({
        ...textIO(language),
        expectedInputs: [...textIO(language).expectedInputs, { type: kind }],
      }).then(
        (s) => s !== 'unavailable',
        () => false,
      )
    void Promise.all([probe('image'), probe('audio')]).then(([image, audio]) => {
      if (alive)
        setKinds([...(image ? ['image' as const] : []), ...(audio ? ['audio' as const] : [])])
    })
    return () => {
      alive = false
    }
  }, [language])

  function dropSession() {
    live.current?.session.destroy()
    live.current = null
  }

  useEffect(
    () => () => {
      live.current?.session.destroy()
      live.current = null
    },
    [],
  )

  async function sessionFor(
    history: Conversation,
    needed: AttachmentKind[],
  ): Promise<LanguageModel> {
    const current = live.current
    // A session belongs to one Conversation, language and system prompt, and expects every input
    // kind it gets.
    if (
      current &&
      current.id === history.id &&
      current.language === language &&
      current.system === systemPrompt &&
      needed.every((k) => current.kinds.includes(k))
    ) {
      return current.session
    }
    dropSession()
    const io = textIO(language)
    const session = await LanguageModel.create({
      initialPrompts: toInitialPrompts(
        systemPrompt,
        history.messages,
        await resolveValues(history.messages),
      ),
      expectedInputs: [...io.expectedInputs, ...needed.map((type) => ({ type }))],
      expectedOutputs: io.expectedOutputs,
    })
    session.addEventListener('contextoverflow', () => setProblem('overflow'))
    live.current = { id: history.id, language, system: systemPrompt, kinds: needed, session }
    return session
  }

  async function send(text: string, attachments: StoredAttachment[]) {
    const history = active
    const user: StoredMessage = { id: crypto.randomUUID(), role: 'user', text, attachments }
    let conversation: Conversation = {
      ...history,
      title: history.title || titleFrom(text || attachments[0]?.name || ''),
      messages: [...history.messages, user],
      updatedAt: Date.now(),
    }
    void save(conversation)
    setActiveId(conversation.id)
    setProblem(null)
    setPending('')
    const controller = new AbortController()
    abort.current = controller
    let reply = ''
    try {
      const session = await sessionFor(history, inputKinds(conversation.messages))
      const message = toPromptMessage(user, await resolveValues([user]))
      await readText(session.promptStreaming([message], { signal: controller.signal }), (t) => {
        reply = t
        setPending(t)
      })
      setUsage({ used: session.contextUsage, window: session.contextWindow })
    } catch (error) {
      // After a stop or a failure the session's state is unclear; the next turn rebuilds it.
      dropSession()
      if (error instanceof DOMException && error.name === 'QuotaExceededError')
        setProblem('too_long')
      else if (!isAbort(error)) toast.add({ title: m.built_in_ai__run_failed(), type: 'error' })
    } finally {
      if (reply) {
        conversation = {
          ...conversation,
          messages: [
            ...conversation.messages,
            { id: crypto.randomUUID(), role: 'assistant', text: reply, attachments: [] },
          ],
          updatedAt: Date.now(),
        }
        void save(conversation)
      }
      abort.current = null
      setPending(null)
    }
  }

  function select(id: string | null) {
    dropSession()
    setActiveId(id)
    if (id === null) setDraft(newConversation<StoredMessage>(Date.now()))
    setUsage(null)
    setProblem(null)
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

  return (
    <div className="grid h-[calc(100dvh-11.5rem)] min-h-[28rem] grid-rows-[minmax(0,1fr)] gap-6 md:grid-cols-[15rem_minmax(0,1fr)]">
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
                  aria-label={m.built_in_ai__conversations()}
                />
              }
            >
              <MessageSquareIcon />
            </DrawerTrigger>
            <DrawerContent>
              <DrawerHeader>
                <DrawerTitle>{m.built_in_ai__conversations()}</DrawerTitle>
              </DrawerHeader>
              <div className="flex max-h-[60dvh] flex-col p-4">{list}</div>
            </DrawerContent>
          </Drawer>
          <h2 className="truncate font-medium">
            {active.title || m.built_in_ai__new_conversation()}
          </h2>
        </div>
        <LanguageFallbackAlert model={model} />
        {problem && (
          <Alert variant={problem === 'too_long' ? 'destructive' : 'default'}>
            <AlertDescription className="row-span-2 self-center">
              {problem === 'too_long' ? m.built_in_ai__too_long() : m.built_in_ai__overflow()}
            </AlertDescription>
            <AlertAction align="center">
              <Button size="sm" variant="outline" onClick={() => select(null)}>
                {m.built_in_ai__new_conversation()}
              </Button>
            </AlertAction>
          </Alert>
        )}
        <div className="min-h-0 flex-1">
          {(active.messages.length > 0 || busy) && (
            <Thread conversation={active} pending={pending} />
          )}
        </div>
        <Composer
          kinds={kinds}
          busy={busy}
          tools={
            <PromptSettings
              model={model}
              systemPrompt={systemPrompt}
              locked={busy}
              onSystemPromptChange={setSystemPrompt}
            />
          }
          status={usage && <ContextMeter used={usage.used} window={usage.window} />}
          onSend={(text, attachments) => void send(text, attachments)}
          onStop={() => abort.current?.abort()}
        />
      </section>
    </div>
  )
}

function Thread({ conversation, pending }: { conversation: Conversation; pending: string | null }) {
  return (
    <MessageScrollerProvider autoScroll>
      <MessageScroller>
        <MessageScrollerViewport>
          <MessageScrollerContent className="gap-6" aria-busy={pending !== null}>
            {conversation.messages.map((message) =>
              message.role === 'user' ? (
                <MessageScrollerItem key={message.id} messageId={message.id} scrollAnchor>
                  <Message align="end">
                    <MessageContent>
                      {message.attachments.map((a) =>
                        a.kind === 'image' ? (
                          <BlobImage
                            key={a.id}
                            blob={a.blob}
                            alt={a.name}
                            className="max-h-48 rounded-2xl"
                          />
                        ) : (
                          <BlobAudio key={a.id} blob={a.blob} className="max-w-full" />
                        ),
                      )}
                      {message.text && (
                        <Bubble align="end" variant="muted">
                          <BubbleContent className="whitespace-pre-wrap">
                            {message.text}
                          </BubbleContent>
                        </Bubble>
                      )}
                    </MessageContent>
                  </Message>
                </MessageScrollerItem>
              ) : (
                <MessageScrollerItem key={message.id} messageId={message.id}>
                  <Message>
                    <MessageContent>
                      <Markdown>{message.text}</Markdown>
                    </MessageContent>
                  </Message>
                </MessageScrollerItem>
              ),
            )}
            {pending !== null && (
              <MessageScrollerItem messageId="pending">
                <Message>
                  <MessageContent>
                    {pending ? (
                      <Markdown streaming>{pending}</Markdown>
                    ) : (
                      <span className="shimmer text-sm">{m.built_in_ai__thinking()}</span>
                    )}
                  </MessageContent>
                </Message>
              </MessageScrollerItem>
            )}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton>
          <ArrowDownIcon />
          <span className="sr-only">{m.built_in_ai__scroll_to_end()}</span>
        </MessageScrollerButton>
      </MessageScroller>
    </MessageScrollerProvider>
  )
}

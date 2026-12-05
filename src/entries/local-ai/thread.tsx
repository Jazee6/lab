import { ArrowDownIcon, BrainIcon } from 'lucide-react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { BlobAudio, BlobImage } from '@/shared/ai/blob-media'
import { Markdown } from '@/shared/ai/markdown'
import { Bubble, BubbleContent } from '@/shared/ui/bubble'
import { Marker, MarkerContent } from '@/shared/ui/marker'
import { Message, MessageContent } from '@/shared/ui/message'
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@/shared/ui/message-scroller'
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@/shared/ui/trace'

import type { LocalConversation, LocalMessage, Stats } from './conversation'
import { findModel } from './models'

/** A reply being written: what has come so far, split into reasoning and text. */
export type Pending = { reasoning: string; text: string; thinking: boolean; modelId: string }

function Reasoning({ text, running }: { text: string; running: boolean }) {
  return (
    <Trace>
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine status={running ? 'running' : undefined}>
            <TraceIcon>
              <BrainIcon />
            </TraceIcon>
            <TraceTitle>{running ? m.local_ai__thinking() : m.local_ai__thought()}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <Markdown streaming={running}>{text}</Markdown>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}

/** Which Model wrote the reply, and how fast. */
function Footer({ modelId, stats }: { modelId?: string; stats?: Stats }) {
  const name = findModel(modelId, 'chat')?.name
  if (!name && !stats) return null
  const format = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 })
  const parts = [
    name,
    stats &&
      stats.tokensPerSecond > 0 &&
      m.local_ai__tokens_per_second({ value: format.format(stats.tokensPerSecond) }),
    stats && m.local_ai__first_token({ value: format.format(stats.ttftMs / 1000) }),
  ].filter(Boolean)
  return <p className="text-muted-foreground text-xs">{parts.join(' · ')}</p>
}

function Reply({ message }: { message: LocalMessage }) {
  return (
    <Message>
      <MessageContent>
        {message.reasoning && <Reasoning text={message.reasoning} running={false} />}
        {message.text && <Markdown>{message.text}</Markdown>}
        <Footer modelId={message.modelId} stats={message.stats} />
      </MessageContent>
    </Message>
  )
}

function Question({ message }: { message: LocalMessage }) {
  return (
    <Message align="end">
      <MessageContent>
        {message.attachments.map((a) =>
          a.kind === 'image' ? (
            <BlobImage key={a.id} blob={a.blob} alt={a.name} className="max-h-48 rounded-2xl" />
          ) : (
            <BlobAudio key={a.id} blob={a.blob} className="max-w-full" />
          ),
        )}
        {message.text && (
          <Bubble align="end" variant="muted">
            <BubbleContent className="whitespace-pre-wrap">{message.text}</BubbleContent>
          </Bubble>
        )}
      </MessageContent>
    </Message>
  )
}

export function Thread({
  conversation,
  pending,
}: {
  conversation: LocalConversation
  pending: Pending | null
}) {
  return (
    <MessageScrollerProvider autoScroll>
      <MessageScroller>
        <MessageScrollerViewport>
          <MessageScrollerContent className="gap-6" aria-busy={pending !== null}>
            {conversation.messages.map((message, index) => (
              <MessageScrollerItem
                key={message.id}
                messageId={message.id}
                scrollAnchor={message.role === 'user'}
              >
                <div className="flex flex-col gap-6">
                  {index > 0 && message.id === conversation.contextStart && (
                    <Marker variant="separator">
                      <MarkerContent>{m.local_ai__context_cut()}</MarkerContent>
                    </Marker>
                  )}
                  {message.role === 'user' ? (
                    <Question message={message} />
                  ) : (
                    <Reply message={message} />
                  )}
                </div>
              </MessageScrollerItem>
            ))}
            {pending !== null && (
              <MessageScrollerItem messageId="pending">
                <Message>
                  <MessageContent>
                    {pending.reasoning && (
                      <Reasoning text={pending.reasoning} running={pending.thinking} />
                    )}
                    {pending.text ? (
                      <Markdown streaming>{pending.text}</Markdown>
                    ) : (
                      !pending.reasoning && (
                        <span className="shimmer text-sm">{m.local_ai__waiting()}</span>
                      )
                    )}
                  </MessageContent>
                </Message>
              </MessageScrollerItem>
            )}
          </MessageScrollerContent>
        </MessageScrollerViewport>
        <MessageScrollerButton>
          <ArrowDownIcon />
          <span className="sr-only">{m.local_ai__scroll_to_end()}</span>
        </MessageScrollerButton>
      </MessageScroller>
    </MessageScrollerProvider>
  )
}

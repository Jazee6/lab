import type { ThinkingStyle } from './models'

/** Special tokens that may end a reply; kept in the stream so the reasoning markers survive. */
const END_TOKENS = ['<|im_end|>', '<|endoftext|>', '<turn|>', '<eos>']
const THINK_CLOSE = '</think>'
const CHANNEL_OPEN = '<|channel>thought'
const CHANNEL_CLOSE = '<channel|>'

export type Split = {
  reasoning: string
  text: string
  /** Still inside the reasoning: no closing marker yet. */
  thinking: boolean
}

/** Drops a tag that has started at the very end but not finished, so it never flashes on screen. */
function hidePartialTag(text: string): string {
  const open = text.lastIndexOf('<')
  return open !== -1 && !text.slice(open).includes('>') && text.length - open < 20
    ? text.slice(0, open)
    : text
}

function stripEnd(text: string): string {
  let out = text
  for (const token of END_TOKENS) out = out.replaceAll(token, '')
  return out
}

/**
 * Splits the raw text a Model has written so far into reasoning and reply. With `think-tag`, a
 * thinking prompt already ends in `<think>`, so the reply starts inside the reasoning.
 */
export function splitReasoning(raw: string, style: ThinkingStyle, thinking: boolean): Split {
  const text = stripEnd(raw)
  if (style === 'think-tag') {
    const body = text.replace(/^\s*<think>/, '')
    const close = body.indexOf(THINK_CLOSE)
    if (close !== -1) {
      return {
        reasoning: body.slice(0, close).trim(),
        text: hidePartialTag(body.slice(close + THINK_CLOSE.length)).trim(),
        thinking: false,
      }
    }
    if (!thinking) return { reasoning: '', text: hidePartialTag(body).trim(), thinking: false }
    return { reasoning: hidePartialTag(body).trim(), text: '', thinking: true }
  }
  const body = text.trimStart()
  if (!body.startsWith(CHANNEL_OPEN)) {
    // A reply may begin with an unfinished `<|channel>`; hold it back until it is clear.
    if (CHANNEL_OPEN.startsWith(body)) return { reasoning: '', text: '', thinking }
    return { reasoning: '', text: hidePartialTag(body).trim(), thinking: false }
  }
  const rest = body.slice(CHANNEL_OPEN.length)
  const close = rest.indexOf(CHANNEL_CLOSE)
  if (close === -1) return { reasoning: hidePartialTag(rest).trim(), text: '', thinking: true }
  return {
    reasoning: rest.slice(0, close).trim(),
    text: hidePartialTag(rest.slice(close + CHANNEL_CLOSE.length)).trim(),
    thinking: false,
  }
}

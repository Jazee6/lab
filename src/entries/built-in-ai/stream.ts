/** Reads a stream of text deltas, reporting the text so far after each one; resolves the whole text. */
export async function readText(
  stream: ReadableStream<string>,
  onText: (text: string) => void,
): Promise<string> {
  const reader = stream.getReader()
  let text = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return text
      text += value
      onText(text)
    }
  } finally {
    reader.releaseLock()
  }
}

export const isAbort = (error: unknown) =>
  error instanceof DOMException && error.name === 'AbortError'

import { useEffect, useRef, useState } from 'react'

import type { ScanHit } from './scan'
import { loadScanner } from './scanner'

export type DecodeState =
  | { status: 'idle' }
  | { status: 'camera' }
  | { status: 'decoding'; preview: string }
  | { status: 'done'; preview: string | null; hits: ScanHit[] }
  | { status: 'failed'; preview: string | null }

/**
 * Decode state lives with the page, not the Decode tab, so a global paste can start decoding
 * from an event handler and results survive switching tabs.
 */
export function useDecoder() {
  const [state, setState] = useState<DecodeState>({ status: 'idle' })
  const runRef = useRef(0)

  const preview = 'preview' in state ? state.preview : null
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview)
    },
    [preview],
  )

  async function decode(blob: Blob) {
    const run = ++runRef.current
    const url = URL.createObjectURL(blob)
    setState({ status: 'decoding', preview: url })
    try {
      const hits = await (await loadScanner()).scanImage(blob)
      if (run === runRef.current) setState({ status: 'done', preview: url, hits })
    } catch {
      if (run === runRef.current) setState({ status: 'failed', preview: url })
    }
  }

  const set = (next: DecodeState) => {
    runRef.current++
    setState(next)
  }

  return {
    state,
    decode,
    startCamera: () => set({ status: 'camera' }),
    showHits: (hits: ScanHit[]) => set({ status: 'done', preview: null, hits }),
    reset: () => set({ status: 'idle' }),
  }
}

export type Decoder = ReturnType<typeof useDecoder>

import { useEffect, useRef, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { toast } from '@/shared/ui/toast'

/** Records from the microphone, stopping on its own after `maxSeconds`. */
export function useRecorder(maxSeconds: number, onClip: (blob: Blob) => void) {
  const [recording, setRecording] = useState(false)
  const recorder = useRef<MediaRecorder | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(
    () => () => {
      clearTimeout(timer.current)
      recorder.current?.stop()
    },
    [],
  )

  async function start() {
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      toast.add({ title: m.local_ai__mic_denied(), type: 'error' })
      return
    }
    const chunks: Blob[] = []
    const media = new MediaRecorder(stream)
    media.addEventListener('dataavailable', (e) => chunks.push(e.data))
    media.addEventListener('stop', () => {
      clearTimeout(timer.current)
      for (const track of stream.getTracks()) track.stop()
      recorder.current = null
      setRecording(false)
      if (chunks.length) onClip(new Blob(chunks, { type: media.mimeType }))
    })
    media.start()
    recorder.current = media
    setRecording(true)
    timer.current = setTimeout(() => media.stop(), maxSeconds * 1000)
  }

  return { recording, start, stop: () => recorder.current?.stop() }
}

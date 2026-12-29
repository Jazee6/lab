import { LanguagesIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia } from '@/shared/ui/empty'
import { Field, FieldLabel } from '@/shared/ui/field'
import { Progress, ProgressLabel, ProgressValue } from '@/shared/ui/progress'
import { Textarea } from '@/shared/ui/textarea'

import { isSupported, useAvailability, useDownload } from './availability'
import { languageName } from './languages'
import { ModelGate } from './model-gate'

const MAX_RESULTS = 5
const MIN_CONFIDENCE = 0.01

/** Language Detector: candidates ranked by confidence, updated as you type. */
export function DetectorView({ onModelChange }: { onModelChange: () => void }) {
  const availability = useAvailability(
    isSupported('language-detector') ? () => LanguageDetector.availability() : null,
    'language-detector',
  )
  const { progress, failed, download } = useDownload(() => {
    availability.recheck()
    onModelChange()
  })

  return (
    <ModelGate
      capability="language-detector"
      status={availability.status}
      progress={progress}
      failed={failed}
      onDownload={() => download((monitor) => LanguageDetector.create({ monitor }))}
    >
      <Detector />
    </ModelGate>
  )
}

function Detector() {
  const locale = getLocale()
  const [text, setText] = useState('')
  const [results, setResults] = useState<LanguageDetectionResult[]>([])
  const detector = useRef<Promise<LanguageDetector> | null>(null)

  useEffect(
    () => () => {
      void detector.current?.then((d) => d.destroy())
    },
    [],
  )

  useEffect(() => {
    if (!text.trim()) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        detector.current ??= LanguageDetector.create()
        const found = await (await detector.current).detect(text, { signal: controller.signal })
        setResults(
          found
            .filter((r) => r.detectedLanguage && (r.confidence ?? 0) >= MIN_CONFIDENCE)
            .slice(0, MAX_RESULTS),
        )
      } catch {
        // Aborted by the next keystroke, or a detection error; the next change tries again.
      }
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [text])

  const shown = text.trim() ? results : []

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Field>
        <FieldLabel htmlFor="detector-input" className="sr-only">
          {m.built_in_ai__detector_input()}
        </FieldLabel>
        <Textarea
          id="detector-input"
          rows={8}
          className="max-h-96"
          placeholder={m.built_in_ai__detector_placeholder()}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      {shown.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LanguagesIcon />
            </EmptyMedia>
            <EmptyDescription>{m.built_in_ai__detector_empty()}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ol className="flex flex-col gap-4" aria-live="polite">
          {shown.map((r) => {
            const code = r.detectedLanguage!
            const percent = Math.round((r.confidence ?? 0) * 100)
            return (
              <li key={code}>
                <Progress value={percent}>
                  <ProgressLabel>
                    {code === 'und' ? m.built_in_ai__undetermined() : languageName(code, locale)}
                  </ProgressLabel>
                  <ProgressValue />
                </Progress>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

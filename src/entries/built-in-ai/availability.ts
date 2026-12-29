import { useEffect, useEffectEvent, useState } from 'react'

import type { Capability } from './capabilities'

/** What the page knows about a Capability: still checking, missing from this browser, or its availability. */
export type Status = 'checking' | 'unsupported' | Availability

/** Whether this browser exposes the Capability's API at all (always false on the server). */
export function isSupported(capability: Capability): boolean {
  switch (capability) {
    case 'prompt':
      return typeof LanguageModel !== 'undefined'
    case 'writer':
      return typeof Writer !== 'undefined'
    case 'rewriter':
      return typeof Rewriter !== 'undefined'
    case 'summarizer':
      return typeof Summarizer !== 'undefined'
    case 'proofreader':
      return typeof Proofreader !== 'undefined'
    case 'translator':
      return typeof Translator !== 'undefined'
    case 'language-detector':
      return typeof LanguageDetector !== 'undefined'
  }
}

/** The availability of a Capability for one language, with otherwise default options. */
export function checkLanguage(capability: Capability, language: string): Promise<Availability> {
  switch (capability) {
    case 'prompt':
      return LanguageModel.availability({
        expectedInputs: [{ type: 'text', languages: [language] }],
        expectedOutputs: [{ type: 'text', languages: [language] }],
      })
    case 'writer':
      return Writer.availability({ expectedInputLanguages: [language], outputLanguage: language })
    case 'rewriter':
      return Rewriter.availability({ expectedInputLanguages: [language], outputLanguage: language })
    case 'summarizer':
      return Summarizer.availability({
        expectedInputLanguages: [language],
        outputLanguage: language,
      })
    case 'proofreader':
      return Proofreader.availability({ expectedInputLanguages: [language] })
    case 'translator':
      return Translator.availability({
        sourceLanguage: 'en',
        targetLanguage: language === 'en' ? 'es' : language,
      })
    case 'language-detector':
      return LanguageDetector.availability()
  }
}

/** The status shown in the navigation: the preferred language first, then English. */
export async function navStatus(capability: Capability, language: string): Promise<Status> {
  if (!isSupported(capability)) return 'unsupported'
  const tryLanguage = (l: string) =>
    checkLanguage(capability, l).catch((): Availability => 'unavailable')
  const first = await tryLanguage(language)
  return first === 'unavailable' && language !== 'en' ? tryLanguage('en') : first
}

/**
 * Runs `probe` whenever `key` changes (or on `recheck`) and reports its result; "checking" until the
 * result for the current key is in. `probe` null means the API is missing.
 */
export function useAvailability(probe: (() => Promise<Availability>) | null, key: string) {
  const [result, setResult] = useState<{ key: string; status: Status } | null>(null)
  const [round, setRound] = useState(0)
  const run = useEffectEvent(() => probe)
  const current = `${key}#${round}`

  useEffect(() => {
    const probeNow = run()
    if (!probeNow) return
    let alive = true
    // A missing global throws synchronously; going through a promise turns that into "unavailable".
    Promise.resolve()
      .then(probeNow)
      .then(
        (status) => alive && setResult({ key: current, status }),
        () => alive && setResult({ key: current, status: 'unavailable' }),
      )
    return () => {
      alive = false
    }
  }, [current])

  const status: Status =
    probe === null ? 'unsupported' : result?.key === current ? result.status : 'checking'
  return { status, recheck: () => setRound((r) => r + 1) }
}

/**
 * Downloads a model by creating (then dropping) an instance. Call `download` straight from a click
 * handler: `create` runs before any await, so the user activation the download needs is kept.
 */
export function useDownload(onDone: () => void) {
  const [progress, setProgress] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)

  function download(create: (monitor: CreateMonitorCallback) => Promise<DestroyableModel>) {
    setProgress(0)
    setFailed(false)
    const pending = create((m) =>
      m.addEventListener('downloadprogress', (e) => setProgress(e.loaded)),
    )
    void pending
      .then((model) => model.destroy())
      .catch(() => setFailed(true))
      .finally(() => {
        setProgress(null)
        onDone()
      })
  }

  return { progress, failed, download }
}

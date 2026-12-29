import { CameraOffIcon } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { Button } from '@/shared/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/shared/ui/empty'
import { Field, FieldLabel } from '@/shared/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui/select'
import { Spinner } from '@/shared/ui/spinner'

import type { ScanHit } from './scan'
import { loadScanner } from './scanner'

const SCAN_INTERVAL_MS = 150

type CameraError = 'denied' | 'unavailable'

export const cameraSupported = () =>
  typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function'

/**
 * Live camera preview that scans frames one at a time and stops at the first hit. The stream is
 * released on success, unmount (tab switch, cancel) and when the page is hidden.
 */
export function CameraScanner({
  onResult,
  onCancel,
}: {
  onResult: (hits: ScanHit[]) => void
  onCancel: () => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [requested, setRequested] = useState<string | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [error, setError] = useState<CameraError | null>(null)
  const [starting, setStarting] = useState(true)
  const found = useEffectEvent((hits: ScanHit[]) => onResult(hits))
  const hidden = useEffectEvent(() => onCancel())

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = () => {
      stopped = true
      clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }

    void (async () => {
      setStarting(true)
      setError(null)
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: requested
            ? { deviceId: { exact: requested } }
            : { facingMode: { ideal: 'environment' } },
        })
      } catch (e) {
        if (stopped) return
        const name = (e as DOMException).name
        setError(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable')
        setStarting(false)
        return
      }
      if (stopped) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const video = videoRef.current
      if (!video) return
      video.srcObject = stream
      await video.play().catch(() => {})
      setStarting(false)
      // Labels and ids are only meaningful once permission has been granted.
      const all = await navigator.mediaDevices.enumerateDevices()
      if (stopped) return
      setDevices(all.filter((d) => d.kind === 'videoinput' && d.deviceId))
      setActive(stream.getVideoTracks()[0]?.getSettings().deviceId ?? null)

      const scanner = await loadScanner()
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) return
      const tick = async () => {
        if (stopped) return
        if (video.readyState >= video.HAVE_CURRENT_DATA && video.videoWidth > 0) {
          canvas.width = video.videoWidth
          canvas.height = video.videoHeight
          ctx.drawImage(video, 0, 0)
          // One decode at a time: the next frame is only taken after this one finishes.
          const hits = await scanner
            .scanImage(ctx.getImageData(0, 0, canvas.width, canvas.height))
            .catch(() => [])
          if (stopped) return
          if (hits.length > 0) {
            stop()
            found(hits)
            return
          }
        }
        timer = setTimeout(() => void tick(), SCAN_INTERVAL_MS)
      }
      void tick()
    })()

    const onVisibility = () => {
      if (document.hidden) hidden()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [requested])

  if (error) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <CameraOffIcon />
          </EmptyMedia>
          <EmptyTitle>{m.qr_code__camera_error_title()}</EmptyTitle>
          <EmptyDescription>
            {error === 'denied' ? m.qr_code__camera_denied() : m.qr_code__camera_unavailable()}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" onClick={onCancel}>
            {m.qr_code__scan_again()}
          </Button>
        </EmptyContent>
      </Empty>
    )
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="bg-muted relative aspect-square w-full max-w-sm overflow-hidden rounded-xl">
        <video ref={videoRef} muted playsInline className="size-full object-cover" />
        {starting && (
          <div className="absolute inset-0 flex items-center justify-center">
            <Spinner />
          </div>
        )}
      </div>
      <div className="flex w-full max-w-sm items-end gap-2">
        {devices.length > 1 && (
          <Field className="flex-1">
            <FieldLabel htmlFor="qr-camera" className="sr-only">
              {m.qr_code__camera()}
            </FieldLabel>
            <Select
              items={devices.map((d, i) => ({
                value: d.deviceId,
                label: d.label || `${m.qr_code__camera()} ${i + 1}`,
              }))}
              value={active}
              onValueChange={(id) => id && setRequested(id)}
            >
              <SelectTrigger id="qr-camera" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {devices.map((d, i) => (
                    <SelectItem key={d.deviceId} value={d.deviceId}>
                      {d.label || `${m.qr_code__camera()} ${i + 1}`}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        )}
        <Button
          variant="outline"
          className={devices.length > 1 ? '' : 'mx-auto'}
          onClick={onCancel}
        >
          {m.qr_code__stop_camera()}
        </Button>
      </div>
    </div>
  )
}

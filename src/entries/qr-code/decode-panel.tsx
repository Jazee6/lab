import { CameraIcon, ImageIcon, ImageUpIcon, ScanSearchIcon } from 'lucide-react'
import { useRef, useState, useSyncExternalStore } from 'react'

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
import { Spinner } from '@/shared/ui/spinner'

import { CameraScanner, cameraSupported } from './camera-scanner'
import { ResultList } from './result-list'
import type { Decoder } from './use-decoder'

const noSubscribe = () => () => {}

export function DecodePanel({ decoder }: { decoder: Decoder }) {
  const { state, decode } = decoder
  // Server and first client render agree on false; the real value follows after hydration.
  const canUseCamera = useSyncExternalStore(noSubscribe, cameraSupported, () => false)
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const preview = 'preview' in state ? state.preview : null

  const pickFile = (files: FileList | null | undefined) => {
    const file = [...(files ?? [])].find((f) => f.type.startsWith('image/'))
    if (file) void decode(file)
  }

  const input = (
    <input
      ref={fileRef}
      type="file"
      accept="image/*"
      aria-label={m.qr_code__choose_image()}
      hidden
      onChange={(e) => {
        pickFile(e.target.files)
        e.target.value = ''
      }}
    />
  )

  if (state.status === 'camera') {
    return <CameraScanner onResult={decoder.showHits} onCancel={decoder.reset} />
  }

  if (state.status === 'idle') {
    return (
      <Empty
        className={dragging ? 'border-primary min-h-80 border' : 'min-h-80 border border-dashed'}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          pickFile(e.dataTransfer.files)
        }}
      >
        {input}
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ImageUpIcon />
          </EmptyMedia>
          <EmptyTitle>{m.qr_code__drop_title()}</EmptyTitle>
        </EmptyHeader>
        <EmptyContent className="flex-row justify-center">
          <Button onClick={() => fileRef.current?.click()}>
            <ImageIcon data-icon="inline-start" />
            {m.qr_code__choose_image()}
          </Button>
          {canUseCamera && (
            <Button variant="outline" onClick={decoder.startCamera}>
              <CameraIcon data-icon="inline-start" />
              {m.qr_code__use_camera()}
            </Button>
          )}
        </EmptyContent>
      </Empty>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {input}
      {preview && (
        <img
          src={preview}
          alt=""
          className="bg-muted max-h-64 self-center rounded-xl object-contain"
        />
      )}
      {state.status === 'decoding' ? (
        <div className="text-muted-foreground flex items-center justify-center gap-2 text-sm">
          <Spinner />
          {m.qr_code__decoding()}
        </div>
      ) : state.status === 'failed' || state.hits.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ScanSearchIcon />
            </EmptyMedia>
            <EmptyTitle>
              {state.status === 'failed'
                ? m.qr_code__decode_failed()
                : m.qr_code__no_result_title()}
            </EmptyTitle>
            <EmptyDescription>{m.qr_code__no_result_description()}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ResultList hits={state.hits} />
      )}
      <Button variant="outline" className="self-center" onClick={decoder.reset}>
        {m.qr_code__scan_again()}
      </Button>
    </div>
  )
}

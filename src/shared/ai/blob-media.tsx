import { useCallback } from 'react'

/** A ref that points the element at an object URL for `blob`, revoked when the element goes away. */
function useBlobSource<T extends HTMLImageElement | HTMLAudioElement>(blob: Blob) {
  return useCallback(
    (element: T | null) => {
      if (!element) return
      const url = URL.createObjectURL(blob)
      element.src = url
      return () => URL.revokeObjectURL(url)
    },
    [blob],
  )
}

export function BlobImage({
  blob,
  alt,
  className,
}: {
  blob: Blob
  alt: string
  className?: string
}) {
  return <img ref={useBlobSource<HTMLImageElement>(blob)} alt={alt} className={className} />
}

export function BlobAudio({ blob, className }: { blob: Blob; className?: string }) {
  return <audio ref={useBlobSource<HTMLAudioElement>(blob)} controls className={className} />
}

/**
 * Model files this site serves itself instead of linking to their source (ADR-0012), so a third
 * party removing or replacing them can't break or change a Model. The build fetches each one from a
 * pinned revision, checks its hash and writes it under `path`; each must stay under the 25 MiB
 * Workers asset limit. No imports: scripts/models/fetch.ts runs this on Bun at build time.
 */
export type HostedFile = {
  /** Where the site serves it. */
  path: string
  /** A pinned revision, never a branch. */
  source: string
  sha256: string
  bytes: number
}

const PP_OCR =
  'https://huggingface.co/snowfluke/ppu-paddle-ocr-models/resolve/5ca4c255d642787ddb6a1aade37055b951ff211a/'

export const HOSTED = {
  ppOcrDetection: {
    path: '/models/pp-ocrv6-small/det.onnx',
    source: `${PP_OCR}detection/PP-OCRv6_small_det.onnx`,
    sha256: 'd73e0058b7a8086bbd57f3d10b8bcd4ff95363f67e06e2762b5e814fe9c9410e',
    bytes: 9_880_512,
  },
  ppOcrRecognition: {
    path: '/models/pp-ocrv6-small/rec.onnx',
    source: `${PP_OCR}recognition/PP-OCRv6_small_rec.onnx`,
    sha256: '5435fd747c9e0efe15a96d0b378d5bd157e9492ed8fd80edf08f30d02fa24634',
    bytes: 21_159_378,
  },
  ppOcrDictionary: {
    path: '/models/pp-ocrv6-small/dict.txt',
    source: `${PP_OCR}recognition/ppocrv6_dict.txt`,
    sha256: '41557512862dfe31970cf22407742b629725461dd84c0d8771bde9c87c2202c8',
    bytes: 74_948,
  },
} satisfies Record<string, HostedFile>

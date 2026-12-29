import { prepareZXingModule, readBarcodes, type ReaderOptions } from 'zxing-wasm/reader'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

/**
 * zxing-wasm wrapper. Only reached through `loadScanner()` (a dynamic import), so neither the
 * wasm nor this module ends up in the worker or the initial page bundle. The wasm is served from
 * our own origin instead of zxing-wasm's default jsDelivr URL.
 */

prepareZXingModule({
  overrides: {
    locateFile: (path: string, prefix: string) =>
      path.endsWith('.wasm') ? wasmUrl : prefix + path,
  },
})

export type ScanHit = { text: string }

/** Generous settings for real-world photos and screenshots. */
const LENIENT: ReaderOptions = { formats: ['QRCode'], maxNumberOfSymbols: 16 }

/**
 * Strict settings for checking our own output: no inversion, rotation or extra effort, so a code
 * that only passes because zxing tried hard is reported as risky.
 */
const STRICT: ReaderOptions = {
  formats: ['QRCode'],
  tryHarder: false,
  tryRotate: false,
  tryInvert: false,
  tryDownscale: false,
  maxNumberOfSymbols: 1,
}

const hits = (results: Awaited<ReturnType<typeof readBarcodes>>): ScanHit[] =>
  results.filter((r) => r.isValid).map((r) => ({ text: r.text }))

export async function scanImage(input: Blob | ImageData): Promise<ScanHit[]> {
  return hits(await readBarcodes(input, LENIENT))
}

/** Whether a strict reader reads back exactly `expected`. */
export async function verifyImage(input: ImageData, expected: string): Promise<boolean> {
  const results = hits(await readBarcodes(input, STRICT))
  return results.some((r) => r.text === expected)
}

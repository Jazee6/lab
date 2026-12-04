/** What the GPU offers; null when the browser has no usable WebGPU adapter. */
export type Gpu = { f16: boolean } | null

export async function probeGpu(): Promise<Gpu> {
  if (!('gpu' in navigator) || !navigator.gpu) return null
  try {
    const adapter = await navigator.gpu.requestAdapter()
    return adapter ? { f16: adapter.features.has('shader-f16') } : null
  } catch {
    return null
  }
}

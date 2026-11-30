/** Lazy handle to the zxing scanner; resolves to nothing on the server so SSR never bundles it. */
export const loadScanner = (): Promise<typeof import('./scan')> =>
  import.meta.env.SSR ? Promise.reject(new Error('scanner is browser-only')) : import('./scan')

import type { WorkingSpace } from '@/shared/image/plan'

import type { Adjustments } from './adjustments'
import type { Redaction } from './edit'
import { type Matrix, scaleOf, type Size } from './geometry'
import { BLUR, COLOR, GEOMETRY, MIP } from './shaders'

/** What to draw into a target of some size; see Renderer.draw. */
export type RenderParams = {
  /** target pixel → source pixel. */
  toSource: Matrix
  size: Size
  adjustments: Adjustments
  redactions: Redaction[]
  /** Source pixels per Annotation unit, which sizes mosaic blocks. */
  unit: number
  /** The result's longer edge in target pixels, which sizes the blur. */
  reference: number
  /** Shows the untouched source: no Adjustments, no Redactions. */
  original?: boolean
}

/** WebGPU's usage flags; TypeScript's DOM types declare the interfaces but not these constants. */
const BUFFER = { MAP_READ: 0x1, COPY_DST: 0x8, UNIFORM: 0x40, STORAGE: 0x80 } as const
const TEXTURE = {
  COPY_SRC: 0x1,
  COPY_DST: 0x2,
  TEXTURE_BINDING: 0x4,
  RENDER_ATTACHMENT: 0x10,
} as const
const MAP_READ = 0x1

const MAX_REDACTIONS = 64
const REDACTION_BYTES = 32
const FORMAT: GPUTextureFormat = 'rgba8unorm'
const MAX_BLUR_TAPS = 48
/** Readback goes through buffers of at most this many bytes, a band of rows at a time. */
const BAND_BYTES = 64 * 1024 * 1024

type Targets = { size: Size; geo: GPUTexture; h: GPUTexture; v: GPUTexture }

/**
 * The WebGPU side of the editor (ADR-0014): holds the source as a mipmapped texture and runs
 * geometry + Redaction → optional blur → Adjustments into a canvas or a texture read back for export.
 */
export class Renderer {
  private source: GPUTexture | null = null
  private sourceSize: Size = { width: 0, height: 0 }
  private targets: Targets | null = null
  private readonly sampler: GPUSampler
  private readonly pipelines = new Map<string, GPURenderPipeline>()
  private readonly geoUniform: GPUBuffer
  private readonly redactionBuffer: GPUBuffer
  private readonly blurUniforms: [GPUBuffer, GPUBuffer]
  private readonly colorUniform: GPUBuffer
  readonly canvasFormat: GPUTextureFormat

  private constructor(readonly device: GPUDevice) {
    this.sampler = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
    })
    const uniform = (size: number) =>
      device.createBuffer({ size, usage: BUFFER.UNIFORM | BUFFER.COPY_DST })
    this.geoUniform = uniform(48)
    this.blurUniforms = [uniform(32), uniform(32)]
    this.colorUniform = uniform(48)
    this.redactionBuffer = device.createBuffer({
      size: MAX_REDACTIONS * REDACTION_BYTES,
      usage: BUFFER.STORAGE | BUFFER.COPY_DST,
    })
    this.canvasFormat = navigator.gpu.getPreferredCanvasFormat()
  }

  /** null when this browser has no usable WebGPU. */
  static async create(): Promise<Renderer | null> {
    if (typeof navigator === 'undefined' || !navigator.gpu) return null
    try {
      const adapter = await navigator.gpu.requestAdapter()
      if (!adapter) return null
      const device = await adapter.requestDevice({
        requiredLimits: {
          maxTextureDimension2D: adapter.limits.maxTextureDimension2D,
          maxBufferSize: adapter.limits.maxBufferSize,
        },
      })
      return new Renderer(device)
    } catch {
      return null
    }
  }

  /** The longest edge a source may have. */
  get maxEdge(): number {
    return this.device.limits.maxTextureDimension2D
  }

  destroy(): void {
    this.source?.destroy()
    this.dropTargets()
    this.device.destroy()
  }

  /** Uploads the decoded pixels as they are (no colour conversion) and builds their mip levels. */
  setSource(image: ImageData): void {
    this.source?.destroy()
    const { width, height } = image
    const levels = Math.floor(Math.log2(Math.max(width, height))) + 1
    const texture = this.device.createTexture({
      size: { width, height },
      format: FORMAT,
      mipLevelCount: levels,
      usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST | TEXTURE.RENDER_ATTACHMENT,
    })
    this.device.queue.writeTexture(
      { texture },
      image.data,
      { bytesPerRow: width * 4, rowsPerImage: height },
      { width, height },
    )
    const encoder = this.device.createCommandEncoder()
    const pipeline = this.pipeline('mip', MIP, FORMAT)
    for (let level = 1; level < levels; level++) {
      const bindGroup = this.device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          {
            binding: 0,
            resource: texture.createView({ baseMipLevel: level - 1, mipLevelCount: 1 }),
          },
          { binding: 1, resource: this.sampler },
        ],
      })
      this.pass(
        encoder,
        texture.createView({ baseMipLevel: level, mipLevelCount: 1 }),
        pipeline,
        bindGroup,
      )
    }
    this.device.queue.submit([encoder.finish()])
    this.source = texture
    this.sourceSize = { width, height }
  }

  /** Sets up a canvas to show the working space's colours as they are. */
  configure(context: GPUCanvasContext, space: WorkingSpace): void {
    context.configure({
      device: this.device,
      format: this.canvasFormat,
      colorSpace: space === 'p3' ? 'display-p3' : 'srgb',
      alphaMode: 'premultiplied',
    })
  }

  /** Draws into a canvas, which must already be params.size and configured. */
  drawToCanvas(context: GPUCanvasContext, params: RenderParams): void {
    if (!this.source) return
    const encoder = this.device.createCommandEncoder()
    this.encode(encoder, params, context.getCurrentTexture().createView(), this.canvasFormat, true)
    this.device.queue.submit([encoder.finish()])
  }

  /** Renders at params.size and reads the straight-alpha pixels back. */
  async read(params: RenderParams): Promise<Uint8ClampedArray<ArrayBuffer>> {
    if (!this.source) throw new Error('No source')
    const { width, height } = params.size
    const out = this.device.createTexture({
      size: { width, height },
      format: FORMAT,
      usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.COPY_SRC,
    })
    try {
      const encoder = this.device.createCommandEncoder()
      this.encode(encoder, params, out.createView(), FORMAT, false)
      this.device.queue.submit([encoder.finish()])
      // Rows are padded to 256 bytes in the buffer; the padding is dropped on the way out.
      const rowBytes = width * 4
      const paddedRow = Math.ceil(rowBytes / 256) * 256
      const limit = Math.min(BAND_BYTES, this.device.limits.maxBufferSize)
      const bandRows = Math.max(1, Math.floor(limit / paddedRow))
      const pixels = new Uint8ClampedArray(rowBytes * height)
      const buffer = this.device.createBuffer({
        size: paddedRow * Math.min(bandRows, height),
        usage: BUFFER.COPY_DST | BUFFER.MAP_READ,
      })
      try {
        for (let y = 0; y < height; y += bandRows) {
          const rows = Math.min(bandRows, height - y)
          const copy = this.device.createCommandEncoder()
          copy.copyTextureToBuffer(
            { texture: out, origin: { x: 0, y } },
            { buffer, bytesPerRow: paddedRow, rowsPerImage: rows },
            { width, height: rows },
          )
          this.device.queue.submit([copy.finish()])
          await buffer.mapAsync(MAP_READ, 0, paddedRow * rows)
          const band = new Uint8Array(buffer.getMappedRange(0, paddedRow * rows))
          for (let row = 0; row < rows; row++) {
            pixels.set(
              band.subarray(row * paddedRow, row * paddedRow + rowBytes),
              (y + row) * rowBytes,
            )
          }
          buffer.unmap()
        }
      } finally {
        buffer.destroy()
      }
      return pixels
    } finally {
      out.destroy()
    }
  }

  private encode(
    encoder: GPUCommandEncoder,
    params: RenderParams,
    target: GPUTextureView,
    format: GPUTextureFormat,
    premultiply: boolean,
  ): void {
    const source = this.source!
    const t = this.targetsFor(params.size)
    const adjust = params.original ? null : params.adjustments
    const redactions = params.original ? [] : params.redactions.slice(0, MAX_REDACTIONS)
    const m = params.toSource
    const level = Math.max(0, Math.log2(scaleOf(m)))
    this.device.queue.writeBuffer(
      this.geoUniform,
      0,
      new Float32Array([
        m[0],
        m[1],
        m[2],
        m[3],
        m[4],
        m[5],
        this.sourceSize.width,
        this.sourceSize.height,
        level,
        redactions.length,
        0,
        0,
      ]),
    )
    if (redactions.length > 0) {
      const data = new Float32Array(redactions.length * 8)
      redactions.forEach((r, i) => {
        const x0 = Math.min(r.a.x, r.b.x)
        const y0 = Math.min(r.a.y, r.b.y)
        const x1 = Math.max(r.a.x, r.b.x)
        const y1 = Math.max(r.a.y, r.b.y)
        const block = Math.min(
          60 * params.unit,
          Math.max(6 * params.unit, 4, Math.min(x1 - x0, y1 - y0) / 8),
        )
        data.set([x0, y0, x1, y1, r.style === 'blur' ? 1 : 0, block, 0, 0], i * 8)
      })
      this.device.queue.writeBuffer(this.redactionBuffer, 0, data)
    }

    const geometry = this.pipeline('geometry', GEOMETRY, FORMAT)
    this.pass(
      encoder,
      t.geo.createView(),
      geometry,
      this.device.createBindGroup({
        layout: geometry.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: source.createView() },
          { binding: 1, resource: this.sampler },
          { binding: 2, resource: { buffer: this.geoUniform } },
          { binding: 3, resource: { buffer: this.redactionBuffer } },
        ],
      }),
    )

    const blur = adjust?.blur ?? 0
    if (blur > 0) {
      const sigma = Math.max(0.5, (blur / 100) * 0.012 * params.reference)
      const step = Math.max(1, (3 * sigma) / MAX_BLUR_TAPS)
      const taps = Math.ceil((3 * sigma) / step)
      const pipeline = this.pipeline('blur', BLUR, FORMAT)
      const passes: [GPUTexture, GPUTexture, [number, number], GPUBuffer][] = [
        [t.geo, t.h, [1, 0], this.blurUniforms[0]],
        [t.h, t.v, [0, 1], this.blurUniforms[1]],
      ]
      for (const [from, to, dir, uniform] of passes) {
        this.device.queue.writeBuffer(
          uniform,
          0,
          new Float32Array([...dir, sigma, step, taps, 0, 0, 0]),
        )
        this.pass(
          encoder,
          to.createView(),
          pipeline,
          this.device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: from.createView() },
              { binding: 1, resource: this.sampler },
              { binding: 2, resource: { buffer: uniform } },
            ],
          }),
        )
      }
    }

    const a = adjust ?? null
    const v = (name: keyof Adjustments) => (a ? a[name] / 100 : 0)
    this.device.queue.writeBuffer(
      this.colorUniform,
      0,
      new Float32Array([
        v('exposure'),
        v('contrast'),
        v('highlights'),
        v('shadows'),
        v('temperature'),
        v('tint'),
        v('saturation'),
        v('vibrance'),
        v('sharpen'),
        v('vignette'),
        premultiply ? 1 : 0,
        blur > 0 ? 1 : 0,
      ]),
    )
    const color = this.pipeline(`color:${format}`, COLOR, format)
    this.pass(
      encoder,
      target,
      color,
      this.device.createBindGroup({
        layout: color.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: t.geo.createView() },
          { binding: 1, resource: (blur > 0 ? t.v : t.geo).createView() },
          { binding: 2, resource: { buffer: this.colorUniform } },
        ],
      }),
    )
  }

  private pass(
    encoder: GPUCommandEncoder,
    view: GPUTextureView,
    pipeline: GPURenderPipeline,
    bindGroup: GPUBindGroup,
  ): void {
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    })
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, bindGroup)
    pass.draw(3)
    pass.end()
  }

  private pipeline(key: string, code: string, format: GPUTextureFormat): GPURenderPipeline {
    let pipeline = this.pipelines.get(key)
    if (!pipeline) {
      const module = this.device.createShaderModule({ code })
      pipeline = this.device.createRenderPipeline({
        layout: 'auto',
        vertex: { module, entryPoint: 'vs' },
        fragment: { module, entryPoint: 'fs', targets: [{ format }] },
        primitive: { topology: 'triangle-list' },
      })
      this.pipelines.set(key, pipeline)
    }
    return pipeline
  }

  private targetsFor(size: Size): Targets {
    const current = this.targets
    if (current && current.size.width === size.width && current.size.height === size.height) {
      return current
    }
    this.dropTargets()
    const texture = () =>
      this.device.createTexture({
        size,
        format: FORMAT,
        usage: TEXTURE.RENDER_ATTACHMENT | TEXTURE.TEXTURE_BINDING,
      })
    this.targets = { size, geo: texture(), h: texture(), v: texture() }
    return this.targets
  }

  private dropTargets(): void {
    if (!this.targets) return
    this.targets.geo.destroy()
    this.targets.h.destroy()
    this.targets.v.destroy()
    this.targets = null
  }
}

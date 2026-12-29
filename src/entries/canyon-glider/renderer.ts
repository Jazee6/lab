import { type Canyon, CELL, KNOT, NOISE_SCALE, NOISE_SIZE, noiseTile, PAD } from './canyon'
import { PRESENT, SCENE, WINDOW_CELLS, WINDOW_KNOTS } from './shaders'

/** WebGPU's usage flags; TypeScript's DOM types declare the interfaces but not these constants. */
const BUFFER = { COPY_DST: 0x8, UNIFORM: 0x40, STORAGE: 0x80 } as const
const TEXTURE = { COPY_DST: 0x2, TEXTURE_BINDING: 0x4, RENDER_ATTACHMENT: 0x10 } as const

const FRAME_FLOATS = 40
/** Knots kept behind the camera. */
const BEHIND = 3
const SCENE_FORMAT = 'rgba8unorm'
const MAX_CANVAS_PIXELS = 8_000_000

export const QUALITIES = ['auto', 'low', 'medium', 'high'] as const
export type Quality = (typeof QUALITIES)[number]

/** Rays per frame, in millions, with the steps each may take and the samples for light shafts. */
const TIERS = {
  auto: { rays: 0.9, steps: 110, shafts: 9 },
  low: { rays: 0.4, steps: 80, shafts: 6 },
  medium: { rays: 0.9, steps: 110, shafts: 9 },
  high: { rays: 2.4, steps: 150, shafts: 16 },
} as const satisfies Record<Quality, { rays: number; steps: number; shafts: number }>
const AUTO_RAYS = { min: 0.2, max: 2.6 } as const
/** GPU time per frame, in ms, that auto quality steers into; 60 fps leaves 16.7. */
const COMFORT = { low: 7, target: 9.5, high: 12.5 } as const
const PROBE_EVERY = 6
const PROBES = 5

export type Vec3 = [number, number, number]

/** Positions are in world space: metres, with y the absolute height. */
export type View = {
  eye: Vec3
  right: Vec3
  up: Vec3
  forward: Vec3
  focal: number
  time: number
  glider: { position: Vec3; right: Vec3; up: Vec3; forward: Vec3 } | null
  /** Seconds since the crash at `crashSite`, or null. */
  dust: number | null
  crashSite: Vec3
  /** 0–1, how closely each wingtip skims the rock. */
  skim: [left: number, right: number]
}

export type Renderer = {
  draw: (canyon: Canyon, view: View) => void
  setQuality: (quality: Quality) => void
}

const wrap = (n: number) => ((n % NOISE_SIZE) + NOISE_SIZE) % NOISE_SIZE

/** null when this browser has no usable WebGPU, or once `signal` aborts, which also frees the GPU. */
export async function createRenderer(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  onLost: () => void,
): Promise<Renderer | null> {
  if (!navigator.gpu) return null
  let device: GPUDevice | undefined
  try {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
    device = await adapter?.requestDevice()
    const context = canvas.getContext('webgpu') as GPUCanvasContext | null
    if (!device || !context || signal.aborted) {
      device?.destroy()
      return null
    }
    return await start(device, context, canvas, signal, onLost)
  } catch (error) {
    console.error(error)
    device?.destroy()
    return null
  }
}

async function start(
  device: GPUDevice,
  context: GPUCanvasContext,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  onLost: () => void,
): Promise<Renderer> {
  const format = navigator.gpu.getPreferredCanvasFormat()
  const sceneModule = device.createShaderModule({ code: SCENE })
  const presentModule = device.createShaderModule({ code: PRESENT })
  const [scenePipeline, presentPipeline] = await Promise.all([
    device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: sceneModule },
      fragment: { module: sceneModule, targets: [{ format: SCENE_FORMAT }] },
    }),
    device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module: presentModule },
      fragment: { module: presentModule, targets: [{ format }] },
    }),
  ])
  signal.throwIfAborted()
  context.configure({ device, format, alphaMode: 'opaque' })

  const uniform = device.createBuffer({
    size: FRAME_FLOATS * 4,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  })
  const knots = device.createBuffer({
    size: WINDOW_KNOTS * 16,
    usage: BUFFER.STORAGE | BUFFER.COPY_DST,
  })
  const marks = device.createBuffer({
    size: WINDOW_CELLS * 32,
    usage: BUFFER.STORAGE | BUFFER.COPY_DST,
  })
  const size = [NOISE_SIZE, NOISE_SIZE, NOISE_SIZE]
  const tile = device.createTexture({
    size,
    dimension: '3d',
    format: 'r8unorm',
    usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
  })
  device.queue.writeTexture(
    { texture: tile },
    noiseTile(),
    { bytesPerRow: NOISE_SIZE, rowsPerImage: NOISE_SIZE },
    size,
  )
  const tiled = device.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
  })
  const smooth = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })
  const sceneGroup = device.createBindGroup({
    layout: scenePipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: uniform } },
      { binding: 1, resource: { buffer: knots } },
      { binding: 2, resource: { buffer: marks } },
      { binding: 3, resource: tile.createView() },
      { binding: 4, resource: tiled },
    ],
  })

  let quality: Quality = 'auto'
  let rays: number = TIERS.auto.rays
  let scene: { texture: GPUTexture; view: GPUTextureView; group: GPUBindGroup } | undefined
  let frames = 0
  let probes: number[] = []

  function resize() {
    const ratio = Math.min(
      devicePixelRatio,
      2,
      Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, canvas.clientWidth * canvas.clientHeight)),
    )
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio))
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    const scale = Math.min(1, Math.sqrt((rays * 1_000_000) / (width * height)))
    const sceneWidth = Math.max(1, Math.round(width * scale))
    const sceneHeight = Math.max(1, Math.round(height * scale))
    if (scene && scene.texture.width === sceneWidth && scene.texture.height === sceneHeight) {
      return scene
    }
    scene?.texture.destroy()
    const texture = device.createTexture({
      size: [sceneWidth, sceneHeight],
      format: SCENE_FORMAT,
      usage: TEXTURE.TEXTURE_BINDING | TEXTURE.RENDER_ATTACHMENT,
    })
    const view = texture.createView()
    scene = {
      texture,
      view,
      group: device.createBindGroup({
        layout: presentPipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: view },
          { binding: 1, resource: smooth },
        ],
      }),
    }
    return scene
  }

  /** Times the GPU rather than the frame rate, which power saving also lowers. */
  function probe() {
    const submitted = performance.now()
    void device.queue.onSubmittedWorkDone().then(() => {
      probes.push(performance.now() - submitted)
      if (probes.length < PROBES) return
      const typical = probes.toSorted((a, b) => a - b)[PROBES >> 1]!
      probes = []
      if (quality !== 'auto' || (typical > COMFORT.low && typical < COMFORT.high)) return
      const change = Math.min(Math.max(COMFORT.target / typical, 0.6), 1.2)
      const next = Math.min(Math.max(rays * change, AUTO_RAYS.min), AUTO_RAYS.max)
      // Each change reallocates the scene, so small ones aren't worth it.
      if (Math.abs(next / rays - 1) > 0.05) rays = next
    })
  }

  const frameData = new Float32Array(FRAME_FLOATS)
  const knotData = new Float32Array(WINDOW_KNOTS * 4)
  const markData = new Float32Array(WINDOW_CELLS * 8)

  function upload(canyon: Canyon, view: View, width: number, height: number) {
    const first = Math.max(0, Math.floor(view.eye[2] / KNOT) + PAD - BEHIND)
    canyon.reach(first + WINDOW_KNOTS)
    const originX = canyon.xs[first]!
    const originY = canyon.floors[first]!
    const originZ = (first - PAD) * KNOT
    for (let i = 0; i < WINDOW_KNOTS; i++) {
      knotData[i * 4] = canyon.xs[first + i]! - originX
      knotData[i * 4 + 1] = canyon.floors[first + i]! - originY
      knotData[i * 4 + 2] = canyon.widths[first + i]!
    }
    const firstCell = Math.floor(originZ / CELL)
    for (let i = 0; i < WINDOW_CELLS; i++) {
      const mark = canyon.landmark(firstCell + i)
      markData.set(
        [mark.kind, mark.z - originZ, mark.offset, mark.height, mark.radius, mark.depth, 0, 0],
        i * 8,
      )
    }

    const local = (p: Vec3): Vec3 => [p[0] - originX, p[1] - originY, p[2] - originZ]
    const { steps, shafts } = TIERS[quality]
    const { glider } = view
    frameData.set([
      width,
      height,
      view.time % 3600,
      steps,
      ...local(view.eye),
      view.focal,
      ...view.right,
      shafts,
      ...view.up,
      view.dust ?? -1,
      ...view.forward,
      firstCell * CELL - originZ,
      wrap(originX / NOISE_SCALE + (canyon.seed & 31)),
      (canyon.seed >>> 5) & 31,
      wrap(originZ / NOISE_SCALE + ((canyon.seed >>> 10) & 31)),
      glider ? 1 : 0,
      ...local(glider?.position ?? view.crashSite),
      view.skim[0],
      ...(glider?.right ?? [1, 0, 0]),
      view.skim[1],
      ...(glider?.up ?? [0, 1, 0]),
      0,
      ...(glider?.forward ?? [0, 0, 1]),
      0,
    ])
    device.queue.writeBuffer(uniform, 0, frameData)
    device.queue.writeBuffer(knots, 0, knotData)
    device.queue.writeBuffer(marks, 0, markData)
  }

  signal.addEventListener('abort', () => device.destroy())
  const fail = () => {
    if (!signal.aborted) onLost()
  }
  void device.lost.then(fail)
  device.addEventListener('uncapturederror', (event) => {
    console.error(event.error)
    fail()
  })

  return {
    setQuality(next) {
      quality = next
      rays = TIERS[next].rays
      probes = []
    },
    draw(canyon, view) {
      if (signal.aborted || canvas.clientWidth === 0 || canvas.clientHeight === 0) return
      const target = resize()
      upload(canyon, view, target.texture.width, target.texture.height)
      const encoder = device.createCommandEncoder()
      const passes = [
        { view: target.view, pipeline: scenePipeline, group: sceneGroup },
        {
          view: context.getCurrentTexture().createView(),
          pipeline: presentPipeline,
          group: target.group,
        },
      ]
      for (const { view: attachment, pipeline, group } of passes) {
        const pass = encoder.beginRenderPass({
          colorAttachments: [{ view: attachment, loadOp: 'clear', storeOp: 'store' }],
        })
        pass.setPipeline(pipeline)
        pass.setBindGroup(0, group)
        pass.draw(3)
        pass.end()
      }
      device.queue.submit([encoder.finish()])
      if (quality === 'auto' && ++frames % PROBE_EVERY === 0) probe()
    },
  }
}

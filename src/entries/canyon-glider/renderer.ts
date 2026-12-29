import { type Canyon, CELL, KNOT, NOISE_SCALE, NOISE_SIZE, noiseTile, PAD, STRETCH } from './canyon'
import {
  BAKE_CARVING,
  BAKE_HEIGHT,
  BAKE_SKY,
  BAKE_SURFACE,
  bakeMips,
  CARVING_SIZE,
  ROCK_SIZE,
  SKY_SIZE,
} from './shaders/bake'
import { FRAME_FLOATS, type FrameValues, packFrame } from './shaders/frame'
import { BLOOM_DOWN, EXPOSE, FINISH, RESOLVE } from './shaders/post'
import { AIR, BLOCK, PROBE, SCENE } from './shaders/scene'
import {
  COMPOSE,
  MOTES,
  SPRITE_FLOATS,
  SPRITE_PASS,
  SPRITES,
  TRAIL_PASS,
  TRAIL_POINTS,
} from './shaders/sprites'
import { CELL_FLOATS, FAR, TILE, WINDOW_CELLS, WINDOW_KNOTS } from './shaders/world'
import type { Weather } from './weather'

/** WebGPU's usage flags; TypeScript's DOM types declare the interfaces but not these constants. */
const BUFFER = {
  MAP_READ: 0x1,
  COPY_SRC: 0x4,
  COPY_DST: 0x8,
  UNIFORM: 0x40,
  STORAGE: 0x80,
  QUERY_RESOLVE: 0x200,
} as const
const TEXTURE = {
  COPY_DST: 0x2,
  TEXTURE_BINDING: 0x4,
  STORAGE_BINDING: 0x8,
  RENDER_ATTACHMENT: 0x10,
} as const
const STAGE = { VERTEX: 0x1, FRAGMENT: 0x2, COMPUTE: 0x4 } as const

/** Knots kept behind the camera. */
const BEHIND = 5
const LIGHT = 'rgba16float'
const BLOOM_LEVELS = 6

export const QUALITIES = ['auto', 'low', 'medium', 'high'] as const
export type Quality = (typeof QUALITIES)[number]

/** Rays per frame and pixels of the picture built from them, in millions, and steps per ray. */
const TIERS = {
  auto: { rays: 1, pixels: 3.7, steps: 110 },
  low: { rays: 0.45, pixels: 1.8, steps: 80 },
  medium: { rays: 0.9, pixels: 3.2, steps: 110 },
  high: { rays: 2, pixels: 6, steps: 140 },
} as const satisfies Record<Quality, { rays: number; pixels: number; steps: number }>
const AUTO_RAYS = { min: 0.25, max: 2.6 } as const
/** GPU time per frame, in ms, that auto quality steers into; 60 fps leaves 16.7. */
const COMFORT = { low: 9.5, target: 11.5, high: 13 } as const
const PROBE_EVERY = 6
const PROBES = 5
/** Seconds the shutter stays open for motion blur. */
/** Lattice cells after which noise coordinates start over: every shader may scale them by a multiple of 0.05. */
const NOISE_WRAP = NOISE_SIZE * 20
const SHUTTER = 1 / 220

export type Vec3 = [number, number, number]
export type Pose = { position: Vec3; right: Vec3; up: Vec3; forward: Vec3 }

/** Positions are in world space: metres, with y the absolute height. */
export type View = {
  eye: Vec3
  right: Vec3
  up: Vec3
  forward: Vec3
  focal: number
  /** Seconds of game time, which slow motion stretches, and of real time since the last picture. */
  time: number
  elapsed: number
  weather: Weather
  glider: (Pose & { roll: number; pitch: number; flex: number }) | null
  /** 0–1 */
  speed: number
  flash: number
  fade: number
  /** Whether fast things blur. */
  blur: boolean
  /** A cut: nothing of the last picture belongs in this one. */
  cut: boolean
}

export type Renderer = {
  draw: (canyon: Canyon, view: View) => void
  setQuality: (quality: Quality) => void
  /** Adds one sprite: see SPRITE for the kinds. */
  spawn: (sprite: Sprite) => void
  /** Where the wingtips are, with a strength from 0 to 1; `grow` starts the next piece of trail. */
  trail: (left: [...Vec3, number], right: [...Vec3, number], grow: boolean) => void
  clear: () => void
}

export type Sprite = {
  kind: number
  at: Vec3
  speed: Vec3
  life: number
  size: number
  drag: number
  /** Game time it starts at. */
  born: number
}

const wrap = (n: number, size: number) => ((n % size) + size) % size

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
    device = await adapter?.requestDevice({
      requiredFeatures: adapter.features.has('timestamp-query') ? ['timestamp-query'] : [],
    })
    const context = canvas.getContext('webgpu') as GPUCanvasContext | null
    if (!device || !context || signal.aborted) {
      device?.destroy()
      return null
    }
    return await start(device, context, canvas, signal, onLost)
  } catch (error) {
    if (!signal.aborted) console.error(error)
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
  const hdr = matchMedia('(dynamic-range: high)').matches
  const format = hdr ? LIGHT : navigator.gpu.getPreferredCanvasFormat()

  const everywhere = STAGE.VERTEX | STAGE.FRAGMENT | STAGE.COMPUTE
  const layoutOf = (entries: Omit<GPUBindGroupLayoutEntry, 'binding' | 'visibility'>[]) =>
    device.createBindGroupLayout({
      entries: entries.map((entry, binding) => ({ binding, visibility: everywhere, ...entry })),
    })
  const uniform = { buffer: { type: 'uniform' } } as const
  const readable = { buffer: { type: 'read-only-storage' } } as const
  const flat = { texture: { sampleType: 'float' } } as const
  const sampler = { sampler: { type: 'filtering' } } as const

  const worldLayout = layoutOf([
    uniform,
    readable,
    readable,
    { texture: { sampleType: 'float', viewDimension: '3d' } },
    sampler,
    { texture: { sampleType: 'float', viewDimension: '3d' } },
    { texture: { sampleType: 'float', viewDimension: '2d-array' } },
    flat,
    sampler,
  ])
  const rough = { texture: { sampleType: 'unfilterable-float' } } as const

  type Draw = { code: string; vertex: string; fragment: string; into: GPUTextureFormat }
  const module = (code: string) => device.createShaderModule({ code })
  function compute(code: string, layouts: GPUBindGroupLayout[] | 'auto') {
    return device.createComputePipelineAsync({
      layout:
        layouts === 'auto' ? 'auto' : device.createPipelineLayout({ bindGroupLayouts: layouts }),
      compute: { module: module(code) },
    })
  }
  function render(
    { code, vertex, fragment, into }: Draw,
    layouts: GPUBindGroupLayout[] | 'auto',
    options: { also?: GPUTextureFormat; blend?: GPUBlendState; strip?: boolean } = {},
  ) {
    const shader = module(code)
    const targets: GPUColorTargetState[] = [{ format: into, blend: options.blend }]
    if (options.also) targets.push({ format: options.also })
    return device.createRenderPipelineAsync({
      layout:
        layouts === 'auto' ? 'auto' : device.createPipelineLayout({ bindGroupLayouts: layouts }),
      vertex: { module: shader, entryPoint: vertex },
      fragment: { module: shader, entryPoint: fragment, targets },
      primitive: { topology: options.strip ? 'triangle-strip' : 'triangle-list' },
    })
  }

  const startsLayout = layoutOf([rough])
  const airLayout = layoutOf([flat])
  const composeLayout = layoutOf([flat, flat, sampler])
  const spriteLayout = layoutOf([flat, readable])
  const probeOut = device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        visibility: STAGE.COMPUTE,
        storageTexture: { access: 'write-only', format: 'r32float' },
      },
    ],
  })
  const over: GPUBlendState = {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  }
  const additive: GPUBlendState = {
    color: { srcFactor: 'one', dstFactor: 'one' },
    alpha: { srcFactor: 'one', dstFactor: 'one' },
  }

  const [
    probePipeline,
    scenePipeline,
    airPipeline,
    composePipeline,
    spritePipeline,
    trailPipeline,
    resolvePipeline,
    downPipeline,
    upPipeline,
    exposePipeline,
    finishPipeline,
    heightPipeline,
    surfacePipeline,
    carvingPipeline,
    skyPipeline,
    halveBytes,
    halveLight,
  ] = await Promise.all([
    compute(PROBE, [worldLayout, probeOut]),
    render(
      { code: SCENE, vertex: 'screen', fragment: 'main', into: LIGHT },
      [worldLayout, startsLayout],
      { also: LIGHT },
    ),
    render({ code: AIR, vertex: 'screen', fragment: 'main', into: LIGHT }, [
      worldLayout,
      airLayout,
    ]),
    render({ code: COMPOSE, vertex: 'screen', fragment: 'main', into: LIGHT }, [
      worldLayout,
      composeLayout,
    ]),
    render(
      { code: SPRITE_PASS, vertex: 'corner', fragment: 'paint', into: LIGHT },
      [worldLayout, spriteLayout],
      { blend: over, strip: true },
    ),
    render(
      { code: TRAIL_PASS, vertex: 'edge', fragment: 'paint', into: LIGHT },
      [worldLayout, spriteLayout],
      { blend: over, strip: true },
    ),
    compute(RESOLVE, 'auto'),
    render({ code: BLOOM_DOWN, vertex: 'vertex', fragment: 'down', into: LIGHT }, 'auto'),
    render({ code: BLOOM_DOWN, vertex: 'vertex', fragment: 'up', into: LIGHT }, 'auto', {
      blend: additive,
    }),
    compute(EXPOSE, 'auto'),
    render({ code: FINISH, vertex: 'vertex', fragment: 'main', into: format }, 'auto'),
    compute(BAKE_HEIGHT, 'auto'),
    compute(BAKE_SURFACE, 'auto'),
    compute(BAKE_CARVING, 'auto'),
    compute(BAKE_SKY, 'auto'),
    compute(bakeMips('rgba8unorm'), 'auto'),
    compute(bakeMips(LIGHT), 'auto'),
  ])
  signal.throwIfAborted()
  context.configure({
    device,
    format,
    alphaMode: 'opaque',
    toneMapping: { mode: hdr ? 'extended' : 'standard' },
  })

  const buffer = (size: number, usage: number) => device.createBuffer({ size, usage })
  const frameBuffer = buffer(FRAME_FLOATS * 4, BUFFER.UNIFORM | BUFFER.COPY_DST)
  const knots = buffer(WINDOW_KNOTS * 16, BUFFER.STORAGE | BUFFER.COPY_DST)
  const cells = buffer(WINDOW_CELLS * CELL_FLOATS * 4, BUFFER.STORAGE | BUFFER.COPY_DST)
  const sprites = buffer(SPRITES * SPRITE_FLOATS * 4, BUFFER.STORAGE | BUFFER.COPY_DST)
  const trails = buffer(TRAIL_POINTS * 2 * 16, BUFFER.STORAGE | BUFFER.COPY_DST)
  const exposure = buffer(16, BUFFER.STORAGE)
  const look = buffer(64, BUFFER.UNIFORM | BUFFER.COPY_DST)

  const group = (
    pipeline: GPUComputePipeline | GPURenderPipeline | GPUBindGroupLayout,
    resources: (GPUTextureView | GPUBuffer | GPUSampler)[],
  ) =>
    device.createBindGroup({
      layout: 'getBindGroupLayout' in pipeline ? pipeline.getBindGroupLayout(0) : pipeline,
      entries: resources.map((resource, binding) => ({
        binding,
        resource: resource instanceof GPUBuffer ? { buffer: resource } : resource,
      })),
    })

  const noise = device.createTexture({
    size: [NOISE_SIZE, NOISE_SIZE, NOISE_SIZE],
    dimension: '3d',
    format: 'r8unorm',
    usage: TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST,
  })
  device.queue.writeTexture(
    { texture: noise },
    noiseTile(),
    { bytesPerRow: NOISE_SIZE, rowsPerImage: NOISE_SIZE },
    [NOISE_SIZE, NOISE_SIZE, NOISE_SIZE],
  )
  const baked = TEXTURE.TEXTURE_BINDING | TEXTURE.STORAGE_BINDING
  const carving = device.createTexture({
    size: [CARVING_SIZE, CARVING_SIZE, CARVING_SIZE],
    dimension: '3d',
    format: LIGHT,
    usage: baked,
  })
  const surfaces = device.createTexture({
    size: [ROCK_SIZE, ROCK_SIZE, 3],
    format: 'rgba8unorm',
    mipLevelCount: Math.log2(ROCK_SIZE) + 1,
    usage: baked,
  })
  const panorama = device.createTexture({
    size: [...SKY_SIZE],
    format: LIGHT,
    mipLevelCount: 9,
    usage: baked,
  })

  function halve(
    encoder: GPUCommandEncoder,
    pipeline: GPUComputePipeline,
    texture: GPUTexture,
    layer = 0,
  ) {
    for (let level = 1; level < texture.mipLevelCount; level++) {
      const slice = (baseMipLevel: number) =>
        texture.createView({
          dimension: '2d',
          baseMipLevel,
          mipLevelCount: 1,
          baseArrayLayer: layer,
          arrayLayerCount: 1,
        })
      const pass = encoder.beginComputePass()
      pass.setPipeline(pipeline)
      pass.setBindGroup(0, group(pipeline, [slice(level - 1), slice(level)]))
      pass.dispatchWorkgroups(
        Math.ceil(Math.max(texture.width >> level, 1) / 8),
        Math.ceil(Math.max(texture.height >> level, 1) / 8),
      )
      pass.end()
    }
  }

  function bakeRock() {
    const heights = device.createTexture({
      size: [ROCK_SIZE, ROCK_SIZE, 3],
      format: LIGHT,
      usage: baked,
    })
    const encoder = device.createCommandEncoder()
    const run = (pipeline: GPUComputePipeline, views: GPUTextureView[], size: number[]) => {
      const pass = encoder.beginComputePass()
      pass.setPipeline(pipeline)
      pass.setBindGroup(0, group(pipeline, views))
      pass.dispatchWorkgroups(size[0]!, size[1], size[2])
      pass.end()
    }
    const side = ROCK_SIZE / 8
    run(heightPipeline, [heights.createView()], [side, side, 3])
    run(
      surfacePipeline,
      [heights.createView(), surfaces.createView({ dimension: '2d-array', mipLevelCount: 1 })],
      [side, side, 3],
    )
    const cube = CARVING_SIZE / 4
    run(carvingPipeline, [carving.createView()], [cube, cube, cube])
    for (let layer = 0; layer < 3; layer++) halve(encoder, halveBytes, surfaces, layer)
    device.queue.submit([encoder.finish()])
    void device.queue.onSubmittedWorkDone().then(() => heights.destroy())
  }
  bakeRock()

  let skyOf = ''
  function bakeSky(weather: Weather, seed: number) {
    const key = `${weather.name} ${seed}`
    if (key === skyOf) return
    skyOf = key
    device.queue.writeBuffer(
      look,
      0,
      new Float32Array([
        ...weather.sun,
        weather.sky,
        ...weather.sunlight,
        weather.turbidity,
        ...weather.horizon,
        weather.clouds,
        ...weather.zenith,
        (seed >>> 0) % 97,
      ]),
    )
    const encoder = device.createCommandEncoder()
    const pass = encoder.beginComputePass()
    pass.setPipeline(skyPipeline)
    pass.setBindGroup(0, group(skyPipeline, [panorama.createView({ mipLevelCount: 1 }), look]))
    pass.dispatchWorkgroups(SKY_SIZE[0] / 8, SKY_SIZE[1] / 8)
    pass.end()
    halve(encoder, halveLight, panorama)
    device.queue.submit([encoder.finish()])
  }

  const repeat = {
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
  } as const
  const smooth = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })
  const world = group(worldLayout, [
    frameBuffer,
    knots,
    cells,
    noise.createView(),
    device.createSampler(repeat),
    carving.createView(),
    surfaces.createView(),
    panorama.createView(),
    device.createSampler({ ...repeat, maxAnisotropy: 8 }),
  ])

  let quality: Quality = 'auto'
  let rays: number = TIERS.auto.rays
  let count = 0
  let probes: number[] = []

  type Target = { texture: GPUTexture; view: GPUTextureView }
  function target(width: number, height: number, usage: number, kind: GPUTextureFormat = LIGHT) {
    const texture = device.createTexture({
      size: [Math.max(1, width), Math.max(1, height)],
      format: kind,
      usage: usage | TEXTURE.TEXTURE_BINDING,
    })
    return { texture, view: texture.createView() }
  }

  /** The finished pictures, this frame's and the last one's, and the bloom made from them. */
  let screen:
    | {
        width: number
        height: number
        pictures: Target[]
        bloom: Target[]
        down: GPUBindGroup[][]
        up: GPUBindGroup[]
        expose: GPUBindGroup
      }
    | undefined
  /** What the rays of one frame draw into. */
  let field:
    | {
        width: number
        height: number
        targets: Target[]
        starts: GPUBindGroup
        scene: GPUBindGroup
        air: GPUBindGroup
        compose: GPUBindGroup
        sprites: GPUBindGroup
        trails: GPUBindGroup
        resolve: GPUBindGroup[]
        finish: GPUBindGroup[]
      }
    | undefined
  let fresh = true

  function resize() {
    const ratio = Math.min(
      devicePixelRatio,
      2,
      Math.sqrt(
        (TIERS[quality].pixels * 1_000_000) / Math.max(1, canvas.clientWidth * canvas.clientHeight),
      ),
    )
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio))
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio))
    const { RENDER_ATTACHMENT, STORAGE_BINDING } = TEXTURE
    if (screen?.width !== width || screen.height !== height) {
      canvas.width = width
      canvas.height = height
      for (const { texture } of [...(screen?.pictures ?? []), ...(screen?.bloom ?? [])])
        texture.destroy()
      const pictures = [0, 1].map(() => target(width, height, STORAGE_BINDING))
      const bloom = Array.from({ length: BLOOM_LEVELS }, (_, i) =>
        target(width >> (i + 1), height >> (i + 1), RENDER_ATTACHMENT),
      )
      screen = {
        width,
        height,
        pictures,
        bloom,
        down: pictures.map((picture) =>
          bloom.map((_, i) => group(downPipeline, [(bloom[i - 1] ?? picture).view, smooth])),
        ),
        up: bloom.slice(1).map((from) => group(upPipeline, [from.view, smooth])),
        expose: group(exposePipeline, [frameBuffer, bloom[BLOOM_LEVELS - 1]!.view, exposure]),
      }
      for (const { texture } of field?.targets ?? []) texture.destroy()
      field = undefined
      fresh = true
    }
    const scale = Math.min(1, Math.sqrt((rays * 1_000_000) / (width * height)))
    // Even sizes, so the air's half resolution lines up.
    const across = Math.max(2, Math.round((width * scale) / 2) * 2)
    const down = Math.max(2, Math.round((height * scale) / 2) * 2)
    if (field?.width !== across || field.height !== down) {
      for (const { texture } of field?.targets ?? []) texture.destroy()
      const starts = target(
        Math.ceil(across / BLOCK),
        Math.ceil(down / BLOCK),
        STORAGE_BINDING,
        'r32float',
      )
      const scene = target(across, down, RENDER_ATTACHMENT)
      const motion = target(across, down, RENDER_ATTACHMENT)
      const air = target(across / 2, down / 2, RENDER_ATTACHMENT)
      const lit = target(across, down, RENDER_ATTACHMENT)
      const { pictures, bloom } = screen
      field = {
        width: across,
        height: down,
        targets: [starts, scene, motion, air, lit],
        starts: group(probeOut, [starts.view]),
        scene: group(startsLayout, [starts.view]),
        air: group(airLayout, [motion.view]),
        compose: group(composeLayout, [scene.view, air.view, smooth]),
        sprites: group(spriteLayout, [motion.view, sprites]),
        trails: group(spriteLayout, [motion.view, trails]),
        resolve: pictures.map((picture, i) =>
          group(resolvePipeline, [
            frameBuffer,
            lit.view,
            motion.view,
            pictures[1 - i]!.view,
            smooth,
            picture.view,
          ]),
        ),
        finish: pictures.map((picture) =>
          group(finishPipeline, [
            frameBuffer,
            picture.view,
            bloom[0]!.view,
            motion.view,
            smooth,
            exposure,
          ]),
        ),
      }
    }
    return { screen, field }
  }

  const clock = device.features.has('timestamp-query')
    ? {
        set: device.createQuerySet({ type: 'timestamp', count: 2 }),
        resolved: buffer(16, BUFFER.QUERY_RESOLVE | BUFFER.COPY_SRC),
        read: buffer(16, BUFFER.MAP_READ | BUFFER.COPY_DST),
      }
    : null

  /** Steers auto quality by a frame's time on the GPU: the frame rate also drops to save power. */
  function weigh(milliseconds: number) {
    probes.push(milliseconds)
    if (probes.length < PROBES) return
    const typical = probes.toSorted((a, b) => a - b)[PROBES >> 1]!
    probes = []
    if (quality !== 'auto' || (typical > COMFORT.low && typical < COMFORT.high)) return
    const change = Math.min(Math.max(COMFORT.target / typical, 0.6), 1.15)
    const next = Math.min(Math.max(rays * change, AUTO_RAYS.min), AUTO_RAYS.max)
    // Each change reallocates the scene, so small ones aren't worth it.
    if (Math.abs(next / rays - 1) > 0.05) rays = next
  }
  function readClock(submitted: number) {
    if (!clock) {
      void device.queue.onSubmittedWorkDone().then(() => weigh(performance.now() - submitted))
      return
    }
    void clock.read.mapAsync(1).then(
      () => {
        const [from, to] = new BigInt64Array(clock.read.getMappedRange())
        clock.read.unmap()
        weigh(Number(to! - from!) / 1e6)
      },
      () => {},
    )
  }

  const frameData = new Float32Array(FRAME_FLOATS)
  const knotData = new Float32Array(WINDOW_KNOTS * 4)
  const cellData = new Float32Array(WINDOW_CELLS * CELL_FLOATS)
  const spriteData = new Float32Array(SPRITE_FLOATS)
  const trailData = new Float32Array(TRAIL_POINTS * 8)
  let nextSprite = 0
  let was: View | undefined

  function upload(canyon: Canyon, view: View, width: number, height: number) {
    const first = Math.max(0, Math.floor(view.eye[2] / KNOT) + PAD - BEHIND)
    canyon.reach(first + WINDOW_KNOTS)
    const origin: Vec3 = [canyon.xs[first]!, canyon.floors[first]!, (first - PAD) * KNOT]
    for (let i = 0; i < WINDOW_KNOTS; i++) {
      const k = first + i
      knotData[i * 4] = canyon.xs[k]! - origin[0]
      knotData[i * 4 + 1] = canyon.floors[k]! - origin[1]
      knotData[i * 4 + 2] = canyon.widths[k]!
      knotData[i * 4 + 3] = canyon.leans[k]!
    }
    const firstCell = Math.floor(origin[2] / CELL)
    for (let i = 0; i < WINDOW_CELLS; i++) {
      const mark = canyon.landmark(firstCell + i)
      const { kind, first: from, ...stretch } = canyon.stretch(firstCell + i)
      cellData.set(
        [
          mark.kind,
          mark.z - origin[2],
          mark.offset,
          mark.height,
          mark.radius,
          mark.depth,
          0,
          0,
          stretch.from - origin[2],
          stretch.to - origin[2],
          stretch.roof,
          // 0 means none, which no falls ahead of the window's start can be at.
          kind === STRETCH.falls ? Math.max((from + 1) * CELL - origin[2], 0.01) : 0,
        ],
        i * CELL_FLOATS,
      )
    }

    const local = (p: Vec3): Vec3 => [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]]
    const last = !was || view.cut ? view : was
    const { weather, glider } = view
    const lastGlider = last.glider ?? glider
    const none: Vec3 = [0, 0, 0]
    canyon.locate(view.eye[2])
    const { roof, from, to } = canyon.stretch(Math.floor(view.eye[2] / CELL))
    const deep = Math.min(view.eye[2] - from, to - view.eye[2])
    const inCave =
      roof > 0 && view.eye[1] - canyon.floor < roof ? Math.min(Math.max(deep / 20, 0), 1) : 0
    const values: FrameValues = {
      eye: local(view.eye),
      time: view.time % 3600,
      right: view.right,
      focal: view.focal,
      up: view.up,
      aspect: width / height,
      forward: view.forward,
      steps: TIERS[quality].steps,
      wasEye: local(last.eye),
      wasFocal: last.focal,
      wasRight: last.right,
      flash: view.flash,
      wasUp: last.up,
      fade: view.fade,
      wasForward: last.forward,
      blur: view.blur ? Math.min(SHUTTER / Math.max(view.elapsed, 1 / 240), 1.6) : 0,
      width,
      height,
      outWidth: canvas.width,
      outHeight: canvas.height,
      jitterX: halton(count % 32, 2) - 0.5,
      jitterY: halton(count % 32, 3) - 0.5,
      count: count % 4096,
      fresh: fresh || view.cut ? 1 : 0,
      noise: [
        wrap(origin[0] / NOISE_SCALE + (canyon.seed & 31), NOISE_WRAP),
        (canyon.seed >>> 5) & 31,
        wrap(origin[2] / NOISE_SCALE + ((canyon.seed >>> 10) & 31), NOISE_WRAP),
      ],
      cells: firstCell * CELL - origin[2],
      tile: [wrap(origin[0], TILE), wrap(origin[1], TILE), wrap(origin[2], TILE)],
      hdr: hdr ? 1 : 0,
      origin,
      far: FAR,
      sun: weather.sun,
      haze: weather.haze,
      sunlight: weather.sunlight,
      shafts: weather.shafts,
      wet: weather.wet,
      grit: weather.grit,
      exposure: weather.exposure,
      elapsed: view.elapsed,
      glider: glider ? local(glider.position) : none,
      gliderOn: glider ? 1 : 0,
      gliderRight: glider?.right ?? none,
      flex: glider?.flex ?? 0,
      gliderUp: glider?.up ?? none,
      roll: glider?.roll ?? 0,
      gliderForward: glider?.forward ?? none,
      pitch: glider?.pitch ?? 0,
      wasGlider: lastGlider ? local(lastGlider.position) : none,
      speed: view.speed,
      wasGliderRight: lastGlider?.right ?? none,
      cave: inCave,
      wasGliderUp: lastGlider?.up ?? none,
      lamps: Math.max(weather.name === 'dusk' ? 0.8 : 0.3, inCave),
      wasGliderForward: lastGlider?.forward ?? none,
      strobe: view.time % 1.2 < 0.06 || (view.time % 1.2 > 0.14 && view.time % 1.2 < 0.2) ? 1 : 0,
    }
    packFrame(values, frameData)
    device.queue.writeBuffer(frameBuffer, 0, frameData)
    device.queue.writeBuffer(knots, 0, knotData)
    device.queue.writeBuffer(cells, 0, cellData)
    device.queue.writeBuffer(trails, 0, trailData)
    was = view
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
    spawn({ kind, at, speed, life, size, drag, born }) {
      spriteData.set([...at, born % 3600, ...speed, life, size, kind, drag, Math.random()])
      device.queue.writeBuffer(sprites, nextSprite * SPRITE_FLOATS * 4, spriteData)
      nextSprite = (nextSprite + 1) % SPRITES
    },
    trail(left, right, grow) {
      if (grow) trailData.copyWithin(0, 4)
      trailData.set(left, (TRAIL_POINTS - 1) * 4)
      trailData.set(right, (TRAIL_POINTS * 2 - 1) * 4)
    },
    clear() {
      trailData.fill(0)
      device.queue.writeBuffer(sprites, 0, new Float32Array(SPRITES * SPRITE_FLOATS))
    },
    draw(canyon, view) {
      if (signal.aborted || canvas.clientWidth === 0 || canvas.clientHeight === 0) return
      bakeSky(view.weather, canyon.seed)
      const { screen: pictures, field: buffers } = resize()
      upload(canyon, view, buffers.width, buffers.height)
      fresh = false
      const turn = count++ % 2
      const timed = clock?.read.mapState === 'unmapped' && count % PROBE_EVERY === 0
      const encoder = device.createCommandEncoder()

      function dispatch(
        pipeline: GPUComputePipeline,
        groups: GPUBindGroup[],
        across: number,
        down: number,
        timestampWrites?: GPUComputePassTimestampWrites,
      ) {
        const pass = encoder.beginComputePass({ timestampWrites })
        pass.setPipeline(pipeline)
        groups.forEach((each, i) => pass.setBindGroup(i, each))
        pass.dispatchWorkgroups(across, down)
        pass.end()
      }
      function paint(
        views: GPUTextureView[],
        draws: [GPURenderPipeline, GPUBindGroup[], vertices?: number, instances?: number][],
        options: { keep?: boolean; timestampWrites?: GPURenderPassTimestampWrites } = {},
      ) {
        const pass = encoder.beginRenderPass({
          colorAttachments: views.map((into) => ({
            view: into,
            loadOp: options.keep ? 'load' : 'clear',
            storeOp: 'store',
          })),
          timestampWrites: options.timestampWrites,
        })
        for (const [pipeline, groups, vertices = 3, instances = 1] of draws) {
          pass.setPipeline(pipeline)
          groups.forEach((each, i) => pass.setBindGroup(i, each))
          pass.draw(vertices, instances)
        }
        pass.end()
      }

      const [, scene, motion, air, lit] = buffers.targets
      dispatch(
        probePipeline,
        [world, buffers.starts],
        Math.ceil(buffers.width / BLOCK / 8),
        Math.ceil(buffers.height / BLOCK / 8),
        timed ? { querySet: clock!.set, beginningOfPassWriteIndex: 0 } : undefined,
      )
      paint([scene!.view, motion!.view], [[scenePipeline, [world, buffers.scene]]])
      paint([air!.view], [[airPipeline, [world, buffers.air]]])
      paint(
        [lit!.view],
        [
          [composePipeline, [world, buffers.compose]],
          [trailPipeline, [world, buffers.trails], 4, (TRAIL_POINTS - 1) * 2],
          [spritePipeline, [world, buffers.sprites], 4, MOTES + SPRITES],
        ],
      )
      dispatch(
        resolvePipeline,
        [buffers.resolve[turn]!],
        Math.ceil(pictures.width / 8),
        Math.ceil(pictures.height / 8),
      )
      pictures.bloom.forEach((level, i) =>
        paint([level.view], [[downPipeline, [pictures.down[turn]![i]!]]]),
      )
      dispatch(exposePipeline, [pictures.expose], 1, 1)
      for (let i = BLOOM_LEVELS - 2; i >= 0; i--) {
        paint([pictures.bloom[i]!.view], [[upPipeline, [pictures.up[i]!]]], { keep: true })
      }
      paint(
        [context.getCurrentTexture().createView()],
        [[finishPipeline, [buffers.finish[turn]!]]],
        {
          timestampWrites: timed ? { querySet: clock!.set, endOfPassWriteIndex: 1 } : undefined,
        },
      )
      if (timed) {
        encoder.resolveQuerySet(clock!.set, 0, 2, clock!.resolved, 0)
        encoder.copyBufferToBuffer(clock!.resolved, 0, clock!.read, 0, 16)
      }
      device.queue.submit([encoder.finish()])
      if (timed || (!clock && count % PROBE_EVERY === 0)) readClock(performance.now())
    },
  }
}

/** Points that fill a pixel evenly, however many of them are taken. */
function halton(index: number, base: number): number {
  let value = 0
  let share = 1
  for (let i = index + 1; i > 0; i = Math.floor(i / base)) {
    share /= base
    value += share * (i % base)
  }
  return value
}

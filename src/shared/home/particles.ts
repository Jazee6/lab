import { DRAW, SIMULATE } from './shaders'
import { flaskTable, iconTable, strokesOf, TABLE_SIZE } from './shapes'

/** WebGPU's usage flags; TypeScript's DOM types declare the interfaces but not these constants. */
const BUFFER = { COPY_DST: 0x8, UNIFORM: 0x40, STORAGE: 0x80 } as const
const STAGE = { VERTEX: 0x1, FRAGMENT: 0x2, COMPUTE: 0x4 } as const

const PARTICLE_FLOATS = 8
const FRAME_FLOATS = 24
const WORKGROUP = 256
const COUNT = { fine: 150_000, coarse: 40_000, min: 20_000 } as const
/** Particles overlapping on an average pixel of the shape, which sets their opacity. */
const COVERAGE = 2.6
const MAX_PIXELS = 6_000_000
/** A frame's GPU work beyond this many ms sheds particles. */
const SLOW_FRAME = 12
const CHECK_EVERY = 30

export type Particles = {
  /** Reforms into an icon, or the flask when null. */
  show: (icon: SVGSVGElement | null) => void
}

/**
 * Runs the homepage's particles on a canvas that covers the viewport, centred on `anchor`, which it
 * follows as the page scrolls. null when this browser has no usable WebGPU, or once `signal` aborts,
 * which also stops running particles. `onLost` reports a GPU failure later on.
 */
export async function createParticles(
  canvas: HTMLCanvasElement,
  anchor: SVGSVGElement,
  signal: AbortSignal,
  onLost: () => void,
): Promise<Particles | null> {
  if (!navigator.gpu) return null
  let device: GPUDevice | undefined
  try {
    const adapter = await navigator.gpu.requestAdapter()
    device = await adapter?.requestDevice()
    const context = canvas.getContext('webgpu') as GPUCanvasContext | null
    if (!device || !context || signal.aborted) {
      device?.destroy()
      return null
    }
    return await start(device, context, canvas, anchor, signal, onLost)
  } catch {
    device?.destroy()
    return null
  }
}

async function start(
  device: GPUDevice,
  context: GPUCanvasContext,
  canvas: HTMLCanvasElement,
  anchor: SVGSVGElement,
  outer: AbortSignal,
  onLost: () => void,
): Promise<Particles> {
  const format = navigator.gpu.getPreferredCanvasFormat()
  const capacity = matchMedia('(pointer: coarse)').matches ? COUNT.coarse : COUNT.fine
  let count: number = capacity

  const uniform = device.createBuffer({
    size: FRAME_FLOATS * 4,
    usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
  })
  const shape = device.createBuffer({
    size: TABLE_SIZE * 16,
    usage: BUFFER.STORAGE | BUFFER.COPY_DST,
  })
  const particles = device.createBuffer({
    size: capacity * PARTICLE_FLOATS * 4,
    usage: BUFFER.STORAGE | BUFFER.COPY_DST,
  })
  device.queue.writeBuffer(particles, 0, scattered(capacity))

  const simulateLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: STAGE.COMPUTE, buffer: { type: 'uniform' } },
      { binding: 1, visibility: STAGE.COMPUTE, buffer: { type: 'storage' } },
      { binding: 2, visibility: STAGE.COMPUTE, buffer: { type: 'read-only-storage' } },
    ],
  })
  const drawLayout = device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        visibility: STAGE.VERTEX | STAGE.FRAGMENT,
        buffer: { type: 'uniform' },
      },
      { binding: 1, visibility: STAGE.VERTEX, buffer: { type: 'read-only-storage' } },
    ],
  })
  const drawModule = device.createShaderModule({ code: DRAW })
  const [simulate, draw] = await Promise.all([
    device.createComputePipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [simulateLayout] }),
      compute: { module: device.createShaderModule({ code: SIMULATE }), entryPoint: 'main' },
    }),
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [drawLayout] }),
      vertex: { module: drawModule, entryPoint: 'vertex' },
      fragment: {
        module: drawModule,
        entryPoint: 'fragment',
        targets: [
          {
            format,
            blend: {
              color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
              alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
            },
          },
        ],
      },
      primitive: { topology: 'triangle-strip' },
    }),
  ])
  const simulateGroup = device.createBindGroup({
    layout: simulateLayout,
    entries: [
      { binding: 0, resource: { buffer: uniform } },
      { binding: 1, resource: { buffer: particles } },
      { binding: 2, resource: { buffer: shape } },
    ],
  })
  const drawGroup = device.createBindGroup({
    layout: drawLayout,
    entries: [
      { binding: 0, resource: { buffer: uniform } },
      { binding: 1, resource: { buffer: particles } },
    ],
  })
  // Another run may own the canvas by now.
  outer.throwIfAborted()
  context.configure({ device, format, alphaMode: 'premultiplied' })

  const abort = new AbortController()
  const signal = AbortSignal.any([abort.signal, outer])
  const flask = flaskTable()
  const tables = new Map<SVGSVGElement, Float32Array<ArrayBuffer>>()
  let isFlask = true
  let changedAt = performance.now()
  device.queue.writeBuffer(shape, 0, flask)

  let ink = readInk(canvas)
  const themeObserver = new MutationObserver(() => {
    ink = readInk(canvas)
  })
  themeObserver.observe(document.documentElement, { attributeFilter: ['class'] })

  // The pointer in CSS pixels; its velocity is worked out per frame.
  const pointer = { x: 0, y: 0, on: false }
  const last = { x: 0, y: 0, on: false }
  const move = (x: number, y: number) => {
    pointer.x = x
    pointer.y = y
    pointer.on = true
  }
  const release = () => {
    pointer.on = false
  }
  window.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'touch') move(event.clientX, event.clientY)
    },
    { signal },
  )
  document.documentElement.addEventListener('pointerleave', release, { signal })
  // Touch events keep coming while the page scrolls, pointer events don't.
  window.addEventListener(
    'touchmove',
    (event) => {
      const touch = event.touches[0]
      if (touch) move(touch.clientX, touch.clientY)
    },
    { signal, passive: true },
  )
  window.addEventListener('touchend', release, { signal })
  window.addEventListener('touchcancel', release, { signal })

  const view = { yaw: 0, pitch: 0.3, strength: 0, vx: 0, vy: 0 }
  const slosh = { x: 0, z: 0, vx: 0, vz: 0 }
  const data = new Float32Array(FRAME_FLOATS)
  let previous = performance.now()
  let frames = 0
  let slow = 0
  let request = 0

  const frame = (now: number) => {
    request = requestAnimationFrame(frame)
    const elapsed = Math.max((now - previous) / 1000, 0.001)
    const dt = Math.min(elapsed, 1 / 30)
    previous = now

    const width = canvas.clientWidth
    const height = canvas.clientHeight
    const box = anchor.getBoundingClientRect()
    if (width === 0 || height === 0 || box.width === 0) return
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(MAX_PIXELS / (width * height)))
    const pixelWidth = Math.max(1, Math.round(width * ratio))
    const pixelHeight = Math.max(1, Math.round(height * ratio))
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth
      canvas.height = pixelHeight
    }

    const unit = box.width / 24
    const x = box.left + box.width / 2
    const y = box.top + box.height / 2
    const ease = (rate: number) => 1 - Math.exp(-rate * dt)

    // A pointer that has just arrived has no speed yet.
    const moving = pointer.on && last.on
    const vx = moving ? (pointer.x - last.x) / unit / elapsed : 0
    const vy = moving ? (last.y - pointer.y) / unit / elapsed : 0
    Object.assign(last, pointer)
    view.vx += (clamp(vx, 90) - view.vx) * ease(18)
    view.vy += (clamp(vy, 90) - view.vy) * ease(18)
    view.strength += ((pointer.on ? 1 : 0) - view.strength) * ease(10)

    const seconds = now / 1000
    const leanX = pointer.on ? clamp((pointer.x - x) / width, 1) : 0
    const leanY = pointer.on ? clamp((pointer.y - y) / height, 1) : 0
    const yaw = leanX * 0.7 + Math.sin(seconds * 0.6) * 0.28
    const pitch = (isFlask ? 0.3 : 0.1) + leanY * 0.4
    const turned = (yaw - view.yaw) * ease(4)
    view.yaw += turned
    view.pitch += (pitch - view.pitch) * ease(4)

    // The liquid's surface is a damped spring, tipped by turning the flask and by the pointer.
    const tip = turned / dt
    slosh.vx += (-slosh.x * 42 - slosh.vx * 1.6 + tip * 2.2 + view.vx * 0.05) * dt
    slosh.vz += (-slosh.z * 42 - slosh.vz * 1.6 + Math.sin(seconds * 0.9) * 0.9) * dt
    slosh.x = clamp(slosh.x + slosh.vx * dt, 0.35)
    slosh.z = clamp(slosh.z + slosh.vz * dt, 0.35)

    const radius = Math.max(0.8, 1 / ratio)
    const layers = (count * Math.PI * radius * radius) / (100 * unit * unit)
    data.set([
      (x / width) * 2 - 1,
      1 - (y / height) * 2,
      (unit / width) * 2,
      (unit / height) * 2,
      view.yaw,
      view.pitch,
      seconds % 3600,
      dt,
      (pointer.x - x) / unit,
      (y - pointer.y) / unit,
      view.vx,
      view.vy,
      ...ink.color,
      ink.dark ? 1 : 0,
      isFlask ? 1 : 0,
      (now - changedAt) / 1000,
      clamp(COVERAGE / layers, 1),
      view.strength,
      slosh.x,
      slosh.z,
      (radius / width) * 2,
      (radius / height) * 2,
    ])
    device.queue.writeBuffer(uniform, 0, data)

    const encoder = device.createCommandEncoder()
    const compute = encoder.beginComputePass()
    compute.setPipeline(simulate)
    compute.setBindGroup(0, simulateGroup)
    compute.dispatchWorkgroups(Math.ceil(count / WORKGROUP))
    compute.end()
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: context.getCurrentTexture().createView(),
          clearValue: { r: 0, g: 0, b: 0, a: 0 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    })
    pass.setPipeline(draw)
    pass.setBindGroup(0, drawGroup)
    pass.draw(4, count)
    pass.end()
    device.queue.submit([encoder.finish()])

    // Timing the GPU rather than the frame rate, which power saving also lowers.
    if (++frames % CHECK_EVERY === 0 && count > COUNT.min) {
      const submitted = performance.now()
      void device.queue.onSubmittedWorkDone().then(() => {
        slow = performance.now() - submitted > SLOW_FRAME ? slow + 1 : 0
        if (slow < 2) return
        slow = 0
        count = Math.max(COUNT.min, Math.round(count * 0.7))
      })
    }
  }
  request = requestAnimationFrame(frame)

  signal.addEventListener('abort', () => {
    cancelAnimationFrame(request)
    themeObserver.disconnect()
    device.destroy()
  })
  const fail = () => {
    if (signal.aborted) return
    abort.abort()
    onLost()
  }
  void device.lost.then(fail)
  device.addEventListener('uncapturederror', fail, { signal })

  return {
    show(icon) {
      let table = flask
      if (icon) {
        table = tables.get(icon) ?? iconTable(strokesOf(icon))
        tables.set(icon, table)
      }
      if (!icon && isFlask) return
      isFlask = !icon
      changedAt = performance.now()
      device.queue.writeBuffer(shape, 0, table)
    },
  }
}

const clamp = (value: number, limit: number) => Math.min(Math.max(value, -limit), limit)

/** A wide, invisible cloud, so the first shape gathers out of nothing. */
function scattered(count: number): Float32Array<ArrayBuffer> {
  const data = new Float32Array(count * PARTICLE_FLOATS)
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2
    const radius = 8 + Math.random() * 14
    data[i * PARTICLE_FLOATS] = Math.cos(angle) * radius
    data[i * PARTICLE_FLOATS + 1] = Math.sin(angle) * radius
    data[i * PARTICLE_FLOATS + 2] = (Math.random() - 0.5) * 16
  }
  return data
}

/** The canvas's text colour as sRGB; painting it resolves any CSS colour syntax. */
function readInk(canvas: HTMLCanvasElement): { color: [number, number, number]; dark: boolean } {
  const context = new OffscreenCanvas(1, 1).getContext('2d')
  if (!context) return { color: [0.5, 0.5, 0.5], dark: false }
  context.fillStyle = getComputedStyle(canvas).color
  context.fillRect(0, 0, 1, 1)
  const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data
  return { color: [r / 255, g / 255, b / 255], dark: r + g + b > 382 }
}

/** Steering from the mouse or the keyboard, whichever moved last. Right and up are positive, -1 to 1. */
export type Controls = {
  /** Call once per tick: keys ease in and out. */
  read: () => [x: number, y: number]
  reset: () => void
}

const KEYS: Record<string, [x: number, y: number]> = {
  KeyW: [0, 1],
  ArrowUp: [0, 1],
  KeyS: [0, -1],
  ArrowDown: [0, -1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
}
/** How far from the middle the pointer steers fully, as a share of the shorter side. */
export const REACH = 0.42
/** Ticks until the pointer steers fully: it still rests on the button that started the Flight. */
const EASE_IN = 45

const clamp = (value: number) => Math.min(Math.max(value, -1), 1)

export function createControls(
  surface: HTMLElement,
  active: () => boolean,
  signal: AbortSignal,
): Controls {
  const held = new Set<string>()
  const pointer = { x: 0, y: 0 }
  const keys = { x: 0, y: 0 }
  let source: 'pointer' | 'keys' = 'pointer'
  let ticks = 0

  surface.addEventListener(
    'pointermove',
    (event) => {
      const box = surface.getBoundingClientRect()
      const reach = Math.min(box.width, box.height) * REACH
      pointer.x = clamp((event.clientX - box.left - box.width / 2) / reach)
      pointer.y = clamp((box.top + box.height / 2 - event.clientY) / reach)
      source = 'pointer'
    },
    { signal },
  )
  window.addEventListener(
    'keydown',
    (event) => {
      if (!KEYS[event.code] || !active() || event.metaKey || event.ctrlKey || event.altKey) return
      event.preventDefault()
      if (source === 'pointer') Object.assign(keys, { x: 0, y: 0 })
      held.add(event.code)
      source = 'keys'
    },
    { signal },
  )
  window.addEventListener('keyup', (event) => held.delete(event.code), { signal })
  window.addEventListener('blur', () => held.clear(), { signal })

  return {
    read() {
      if (source === 'pointer') {
        const share = Math.min(++ticks / EASE_IN, 1) ** 2
        return [pointer.x * share, pointer.y * share]
      }
      let x = 0
      let y = 0
      for (const code of held) {
        x += KEYS[code]![0]
        y += KEYS[code]![1]
      }
      keys.x += (clamp(x) - keys.x) * 0.22
      keys.y += (clamp(y) - keys.y) * 0.22
      return [keys.x, keys.y]
    },
    reset() {
      held.clear()
      Object.assign(keys, { x: 0, y: 0 })
      Object.assign(pointer, { x: 0, y: 0 })
      ticks = 0
    },
  }
}

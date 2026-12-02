import { useCallback, useEffect, useRef, useState } from 'react'

import { type CanvasCrypto, openCanvas } from './crypto'
import { randomIdentity } from './protocol'
import {
  type CanvasStatus,
  joinCanvas,
  newParticipantId,
  type Peer,
  type RosterEntry,
} from './session'

export type { CanvasStatus, RosterEntry } from './session'

const ROSTER_MS = 500
const NO_PEERS = new Map<string, Peer>()

/**
 * One live Canvas: derives its keys, joins it on the relay, and refreshes the roster on a timer.
 * Drawing reads peersRef directly. Mount it once per Canvas Key (key the component by it).
 */
export function useCanvas(canvasKey: string, relayUrl: string) {
  const [canvas, setCanvas] = useState<CanvasCrypto | null>(null)
  const [status, setStatus] = useState<CanvasStatus>('connecting')
  const [roster, setRoster] = useState<RosterEntry[]>([])
  const [self] = useState(() => ({ id: newParticipantId(), ...randomIdentity() }))
  const peersRef = useRef(NO_PEERS)
  const moveRef = useRef<(x: number | null, y: number | null) => void>(() => {})

  useEffect(() => {
    let cancelled = false
    void openCanvas(canvasKey).then((c) => !cancelled && setCanvas(c))
    return () => {
      cancelled = true
    }
  }, [canvasKey])

  useEffect(() => {
    if (!canvas) return
    const session = joinCanvas({ canvas, relayUrl, self, onStatus: setStatus })
    peersRef.current = session.peers
    moveRef.current = session.move
    const timer = setInterval(() => setRoster(session.roster()), ROSTER_MS)
    return () => {
      clearInterval(timer)
      session.close()
      peersRef.current = NO_PEERS
      moveRef.current = () => {}
    }
  }, [canvas, relayUrl, self])

  const move = useCallback((x: number | null, y: number | null) => moveRef.current(x, y), [])

  return { ready: canvas !== null, status, roster, self, peersRef, move }
}

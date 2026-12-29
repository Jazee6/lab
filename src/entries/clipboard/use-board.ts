import { useCallback, useEffect, useRef, useState } from 'react'

import { m } from '@/paraglide/messages.js'
import { toast } from '@/shared/ui/toast'

import { type BoardCrypto, openBoard, openClip, sealClip } from './crypto'
import {
  applyClipEvent,
  type ClientMessage,
  type ClipEvent,
  type ClipRecord,
  PING,
  PONG,
  type ServerMessage,
} from './protocol'

/** A decrypted Clip; text is null when it can't be decrypted with this Board Key. */
export type Clip = { id: string; at: number; text: string | null }

export type BoardStatus = 'connecting' | 'open' | 'reconnecting'

const PING_MS = 30_000
const MAX_BACKOFF_MS = 30_000

const socketUrl = (routeId: string) =>
  `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/_ws/clipboard/${routeId}`

async function decrypt(board: BoardCrypto, record: ClipRecord): Promise<Clip> {
  return { id: record.id, at: record.at, text: await openClip(board, record) }
}

/**
 * Keeps one live, decrypted view of a Board over a self-reconnecting WebSocket.
 * Mount it once per Board Key (key the component by it); state is not reset on key change.
 */
export function useBoard(boardKey: string) {
  const [board, setBoard] = useState<BoardCrypto | null>(null)
  const [clips, setClips] = useState<Clip[] | null>(null)
  const [devices, setDevices] = useState(0)
  const [status, setStatus] = useState<BoardStatus>('connecting')
  const socketRef = useRef<WebSocket | null>(null)

  useEffect(() => {
    let cancelled = false
    void openBoard(boardKey).then((b) => !cancelled && setBoard(b))
    return () => {
      cancelled = true
    }
  }, [boardKey])

  useEffect(() => {
    if (!board) return
    let closed = false
    let attempt = 0
    let retry: ReturnType<typeof setTimeout> | undefined
    let ping: ReturnType<typeof setInterval> | undefined
    // Messages decrypt asynchronously; chaining keeps them in arrival order.
    let queue = Promise.resolve()

    const apply = (event: ClipEvent<Clip>) => setClips((prev) => applyClipEvent(prev ?? [], event))

    const handle = async (message: ServerMessage) => {
      switch (message.type) {
        case 'snapshot':
          setDevices(message.devices)
          return apply({
            type: 'snapshot',
            clips: await Promise.all(message.clips.map((c) => decrypt(board, c))),
          })
        case 'added':
          return apply({ type: 'added', clip: await decrypt(board, message.clip) })
        case 'deleted':
        case 'cleared':
          return apply(message)
        case 'devices':
          return setDevices(message.count)
        case 'error':
          if (message.code === 'rate_limited') {
            toast.add({ title: m.clipboard__rate_limited(), type: 'error' })
          }
      }
    }

    const connect = () => {
      clearTimeout(retry)
      const ws = new WebSocket(socketUrl(board.routeId))
      socketRef.current = ws
      ws.addEventListener('open', () => {
        attempt = 0
        ws.send(JSON.stringify({ type: 'hello', boardId: board.boardId } satisfies ClientMessage))
        setStatus('open')
        ping = setInterval(() => ws.send(PING), PING_MS)
      })
      ws.addEventListener('message', (e) => {
        if (typeof e.data !== 'string' || e.data === PONG) return
        const message = JSON.parse(e.data) as ServerMessage
        queue = queue.then(() => handle(message)).catch(() => {})
      })
      ws.addEventListener('close', () => {
        clearInterval(ping)
        if (closed || socketRef.current !== ws) return
        socketRef.current = null
        setStatus('reconnecting')
        retry = setTimeout(connect, Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempt++))
      })
    }

    // Phones drop sockets in the background; reconnect as soon as the page is back.
    const wake = () => {
      if (document.visibilityState === 'visible' && !socketRef.current) connect()
    }

    connect()
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    return () => {
      closed = true
      clearTimeout(retry)
      clearInterval(ping)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('online', wake)
      socketRef.current?.close()
      socketRef.current = null
    }
  }, [board])

  const send = useCallback((message: ClientMessage) => {
    const ws = socketRef.current
    if (ws?.readyState !== WebSocket.OPEN) {
      toast.add({ title: m.clipboard__not_connected(), type: 'error' })
      return false
    }
    ws.send(JSON.stringify(message))
    return true
  }, [])

  const add = useCallback(
    async (text: string) => !!board && send({ type: 'add', ...(await sealClip(board, text)) }),
    [board, send],
  )
  const remove = useCallback((id: string) => send({ type: 'delete', id }), [send])
  const clear = useCallback(() => send({ type: 'clear' }), [send])

  return { clips, devices, status, add, remove, clear }
}

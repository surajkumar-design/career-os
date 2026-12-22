import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'

const api = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')

export function useSupportLive(access, refresh, ticketId) {
  const [live, setLive] = useState(false)
  const [typingId, setTypingId] = useState(null)
  const signal = useRef(null)
  const channel = useRef(null)
  const pending = useRef(new Map())
  const [receipts, setReceipts] = useState(null)
  const reportReceipt = useCallback((ids, status) => {
    const socket = channel.current
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ ids, status }))
      return
    }
    // The ticket can render before WebSocket authentication finishes.
    for (const id of ids) {
      if (pending.current.get(id) !== 'seen') pending.current.set(id, status)
    }
  }, [])
  const update = useEffectEvent(refresh)

  useEffect(() => {
    if (!access) return
    const queued = pending.current
    let stopped = false
    let socket
    let retry
    let idleTimer
    let lastSent = 0
    signal.current = active => {
      clearTimeout(idleTimer)
      if (!ticketId || socket?.readyState !== WebSocket.OPEN) return
      if (!active) {
        if (lastSent) socket.send('idle')
        lastSent = 0
        return
      }
      if (Date.now() - lastSent >= 1000) {
        socket.send('typing')
        lastSent = Date.now()
      }
      idleTimer = setTimeout(() => signal.current?.(false), 1800)
    }
    let delay = 1000
    const reconnect = () => {
      if (stopped) return
      setLive(false)
      channel.current = null
      setTypingId(null)
      lastSent = 0
      clearTimeout(idleTimer)
      retry = setTimeout(connect, delay)
      delay = Math.min(30000, delay * 2)
    }
    async function connect() {
      try {
        const credentials = typeof access === 'function' ? await access() : access
        if (stopped) return
        const url = new URL(api + '/api/support/live', window.location.origin)
        url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
        socket = new WebSocket(url)
        socket.onopen = () => socket.send(JSON.stringify({ ...credentials, id: ticketId }))
        socket.onmessage = ({ data }) => {
          if (stopped) return
          if (data === 'ready') {
            channel.current = socket
            for (const status of ['seen', 'delivered']) {
              const ids = [...queued].filter(([, value]) => value === status).map(([id]) => id)
              for (let i = 0; i < ids.length; i += 80) reportReceipt(ids.slice(i, i + 80), status)
            }
            queued.clear()
            setTypingId(null)
            delay = 1000
            setLive(true)
          }
          if (data.startsWith('{')) {
            const { ids, status } = JSON.parse(data)
            setReceipts(previous => {
              const byId = previous?.ticketId === ticketId ? { ...previous.byId } : {}
              for (const id of ids) {
                if (byId[id] !== 'seen') byId[id] = status
              }
              return { ticketId, byId }
            })
          }
          if (data === 'typing' || data === 'idle') setTypingId(data === 'typing' ? ticketId : null)
          if (data === 'ready' || data === 'changed') update()
        }
        socket.onclose = reconnect
      } catch {
        reconnect()
      }
    }
    connect()
    // Recover missed changes across API restarts or separate workers.
    const reconcile = setInterval(() => {
      if (!document.hidden) update()
    }, 60000)
    const resume = () => { if (document.hidden) signal.current(false); else update() }
    document.addEventListener('visibilitychange', resume)
    return () => {
      stopped = true
      queued.clear()
      channel.current = null
      signal.current(false)
      signal.current = null
      clearTimeout(retry)
      clearInterval(reconcile)
      document.removeEventListener('visibilitychange', resume)
      socket?.close()
    }
  }, [access, ticketId, reportReceipt])

  return {
    receipts: receipts?.ticketId === ticketId ? receipts?.byId : null,
    reportReceipt,
    connection: live ? 'Live updates on' : 'Connecting to live updates…',
    peerTyping: Boolean(ticketId && typingId === ticketId),
    reportTyping: active => signal.current?.(active),
  }
}

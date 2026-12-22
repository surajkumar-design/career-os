import { useEffect, useRef } from 'react'
import { ticketReceipts } from './supportService'
import './ticketConversation.css'

function Receipt({ status = 'sent' }) {
  const label = { sent: 'Sent', delivered: 'Delivered', seen: 'Seen' }[status]
  return <span className={`ticket-receipt ${status}`} title={label} aria-label={label} role="img">
    <svg width="20" height="14" viewBox="0 0 22 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={status === 'sent' ? 'M5 7l4 4 8-9' : 'M1 7l4 4 8-9'} />
      {status !== 'sent' && <path d="M9 9l2 2 9-9" />}
    </svg>
  </span>
}

export default function TicketConversation({ messages, viewer, original, typing, access, adminReceipts, receipts, reportReceipt }) {
  const chat = useRef(null)
  const ticketId = original?.id ?? access?.id
  const pending = messages.filter(item => item.sender !== viewer && item.receipt !== 'seen')
  const unseen = pending.map(item => item.id).join(',')
  const undelivered = pending.filter(item => item.receipt === 'sent').map(item => item.id).join(',')
  useEffect(() => {
    if (!ticketId || !unseen) return
    const visible = new Set()
    const acknowledged = new Set()
    const timers = new Set()
    let stopped = false
    function send(ids, status) {
      for (let i = 0; i < ids.length; i += 80) {
        const batch = ids.slice(i, i + 80)
        reportReceipt(batch, status)
        const request = access ? ticketReceipts(ticketId, access.token, batch, status)
          : adminReceipts(ticketId, batch, status)
        request.catch(() => {
          if (!stopped) timers.add(setTimeout(() => send(batch, status), 10000))
        })
      }
    }
    const delivery = setTimeout(() => {
      if (undelivered) send(undelivered.split(','), 'delivered')
    }, 0)
    function check() {
      // Side-by-side windows can both show messages even though only one has focus.
      if (!visible.size || document.hidden) return
      const ids = [...visible].filter(id => !acknowledged.has(id))
      ids.forEach(id => acknowledged.add(id))
      send(ids, 'seen')
    }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const id = entry.target.dataset.incoming
        if (entry.isIntersecting && entry.intersectionRect.height > 0) visible.add(id)
        else visible.delete(id)
      }
      check()
    })
    chat.current.querySelectorAll('[data-incoming]').forEach(node => observer.observe(node))
    document.addEventListener('visibilitychange', check)
    return () => {
      stopped = true
      clearTimeout(delivery)
      timers.forEach(clearTimeout)
      observer.disconnect()
      document.removeEventListener('visibilitychange', check)
    }
  }, [access, adminReceipts, ticketId, unseen, undelivered, reportReceipt])
  const first = messages[0]
  const showOriginal = original && !(first?.sender === 'user' && first.message === original.message)
  const entries = showOriginal
    ? [{ id: 'original', sender: 'user', message: original.message, created_at: original.created_at }, ...messages]
    : messages

  return <div ref={chat} className="ticket-chat" role="log" aria-label="Ticket messages">
    {entries.map(item => {
      const mine = item.sender === viewer
      const incoming = !mine && item.id !== 'original' && item.receipt !== 'seen'
      return <article key={item.id} data-incoming={incoming ? item.id : undefined} className={mine ? 'ticket-bubble is-mine' : 'ticket-bubble'}>
        <strong>{mine ? 'You' : item.sender === 'admin' ? 'Career OS support' : 'User'}</strong>
        <p dir="auto">{item.message}</p>
        <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString(undefined, {
          month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
        })}{mine && <Receipt status={item.receipt === 'seen' ? 'seen' : receipts?.[item.id] ?? item.receipt} />}</time>
      </article>
    })}
    <div className="ticket-typing" role="status">
      {typing && <><span>{viewer === 'admin' ? 'User' : 'Career OS support'} is typing</span>
        <span aria-hidden="true"><i /><i /><i /></span></>}
    </div>
  </div>
}

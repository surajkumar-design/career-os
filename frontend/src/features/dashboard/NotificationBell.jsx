import { useEffect, useRef, useState } from 'react'
import { sections } from '../settings/sections'
import { Link, useNavigate } from 'react-router-dom'
import { dateLabel } from '../../lib/dateLabel'
import Icon from './Icon'
import './notificationBell.css'

function alertText({ type, row }, jobs) {
  if (type === 'usage') return ['Daily AI allowance', 'You’ve reached 80% of a daily limit.']
  if (type === 'followup') return [row.title, 'Follow-up due ' + new Date(row.date + 'T00:00:00').toLocaleDateString()]
  const job = jobs.find(item => item.id === row.application_id)
  return [[job?.company, row.round].filter(Boolean).join(' · '), dateLabel(row.starts_at, true)]
}


function AlertLink({ item, jobs, fresh, mark, close }) {
  const [title, detail] = alertText(item, jobs)
  return <Link className="bell-item" to={item.to} data-unread={fresh}
    onClick={() => { if (fresh) mark([item.key]); close?.() }}>
    <span>{title}<small>{detail}</small></span>
    <small>{fresh ? 'Unread' : 'Read'}</small>
  </Link>
}

function BellPanel({ items, jobs, unread, mark, error, close }) {
  const unseen = new Set(unread)
  return <section className="bell-panel" id="bell-panel" aria-label="Notifications">
    <div className="bell-head">
      <b>Notifications <small aria-live="polite">{unread.length} unread</small></b>
      {unread.length > 0 && <button type="button" onClick={() => mark(unread)}>Mark all as read</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="bell-list">
      {!items.length && <p>No current notifications.</p>}
      {items.map(item => <AlertLink key={item.key} item={item} jobs={jobs} fresh={unseen.has(item.key)} mark={mark} close={close} />)}
    </div>
    <Link className="bell-all" to="/notifications" onClick={close}>View all notifications →</Link>
  </section>
}

export function HeaderMenus({ inbox, initial, email, signOut }) {
  const [active, setActive] = useState(null)
  const root = useRef(null)
  const navigate = useNavigate()
  const close = () => setActive(null)
  useEffect(() => {
    if (!active) return
    const outside = event => {
      if (!root.current?.querySelector('[data-menu="' + active.name + '"]')?.contains(event.target)) close()
    }
    const escape = event => {
      if (event.key !== 'Escape') return
      if (root.current?.contains(document.activeElement)) root.current.querySelector('[aria-expanded=true]')?.focus()
      close()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [active])

  function menu(name, label, icon, content) {
    const open = active?.name === name
    return <div className="bell-wrap" data-menu={name}
      onPointerEnter={event => { if (event.pointerType === 'mouse' && !open) setActive({ name }) }}
      onPointerLeave={event => {
        if (open && !active.pinned && !event.currentTarget.contains(document.activeElement)) close()
      }}>
      <button type="button" className={'bell-trigger' + (name === 'account' ? ' ws-avatar' : '')}
        aria-expanded={open} aria-label={label} aria-controls={open ? name + '-panel' : undefined}
        onClick={event => {
          if (name === 'account' && event.detail && window.matchMedia('(hover: hover)').matches) {
            close()
            navigate('/settings')
          } else setActive(open && active.pinned ? null : { name, pinned: true })
        }}>
        {icon}
      </button>
      {open && <div className="bell-bridge">{content}</div>}
    </div>
  }

  const count = inbox.unread.length
  return <div className="header-menus" ref={root}>
    {menu('bell', count + ' unread notifications', <><Icon name="notifications" />{count > 0 && <i />}</>,
      <BellPanel {...inbox} close={close} />)}
    {menu('account', 'Account settings', initial,
      <nav className="bell-panel account-panel" id="account-panel" aria-label="Account settings">
        <div className="bell-head"><b>Settings</b><small>{email}</small></div>
        {Object.entries(sections).map(([id, [title, icon]]) =>
          <Link key={id} to={'/settings?tab=' + id} onClick={close}><Icon name={icon} />{title}</Link>)}
        <button type="button" onClick={() => { close(); signOut() }}><Icon name="logout" />Log out</button>
      </nav>)}
  </div>
}

export function NotificationsPage({ items, jobs, unread, mark, error, followUps, enabled }) {
  const [filter, setFilter] = useState('All')
  const unseen = new Set(unread)
  const counts = { All: items.length, Read: items.length - unread.length, Unread: unread.length }
  const visible = items.filter(item => filter === 'All' || unseen.has(item.key) === (filter === 'Unread'))
  return <section className="ws-card inbox">
    <header>
      <div className="ws-switch" role="group" aria-label="Filter notifications">
        {Object.entries(counts).map(([name, count]) =>
          <button key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}>{name} ({count})</button>)}
      </div>
      {unread.length > 0 && <button className="ws-link" onClick={() => mark(unread)}>Mark all as read</button>}
    </header>
    {error && <p role="alert">{error}</p>}
    {!visible.length && <p role="status">No {filter === 'All' ? 'current' : filter.toLowerCase()} notifications.</p>}
    {visible.map(item => {
      const fresh = unseen.has(item.key)
      return <div className="inbox-row" key={item.key} data-unread={fresh}>
        <AlertLink item={item} jobs={jobs} fresh={fresh} mark={mark} />
        <div className="inbox-actions">
          {fresh && <button className="ws-link" onClick={() => mark([item.key])}>Mark as read</button>}
          {item.type === 'followup' && <button className="ws-link" disabled={followUps.busy} onClick={() => followUps.toggle(item.row)}>Complete follow-up</button>}
        </div>
      </div>
    })}
    {enabled ? <p><Link to="/reminders">Manage reminders</Link> · <Link to="/schedule">View schedule</Link></p> :
      <p>Reminder alerts are off. <Link to="/settings?tab=notifications">Manage notifications</Link></p>}
  </section>
}

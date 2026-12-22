import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Brand from '../../components/Brand'
import TicketConversation from './TicketConversation'
import { replyToTicket, secureAccount, submitSupportRequest, supportTicket } from './supportService'
import { supabase } from '../../supabaseClient'
import './support.css'
import { useSupportLive } from './useSupportLive'

export default function SupportPage({ user }) {
  const [email, setEmail] = useState(user?.email || '')
  const [category, setCategory] = useState('account_access')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const [ticketAccess, setTicketAccess] = useState(() => {
    const id = new URLSearchParams(window.location.search).get('ticket')
    const token = new URLSearchParams(window.location.hash.slice(1)).get('token')
    return id && token ? { id, token } : null
  })
  const [ticket, setTicket] = useState(null)
  const [reply, setReply] = useState('')
  const [secureNotice, setSecureNotice] = useState('')

  const [revision, setRevision] = useState(0)
  const refreshTicket = () => setRevision(value => value + 1)
  const { connection, peerTyping, reportTyping, receipts, reportReceipt } = useSupportLive(ticketAccess, refreshTicket, ticketAccess?.id)
  useEffect(() => {
    if (!ticketAccess) return
    let active = true
    supportTicket(ticketAccess.id, ticketAccess.token)
      .then(result => { if (active) setTicket(result) })
      .catch(problem => { if (active) setError(problem.message) })
    return () => { active = false }
  }, [ticketAccess, revision])

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (category === 'compromised_account' && user && email.trim().toLowerCase() !== user.email?.toLowerCase()) {
        throw new Error('Use your signed-in account email to secure this account.')
      }
      const result = await submitSupportRequest({ email, category, subject, message, website })
      if (result.id && result.token) {
        window.history.replaceState(null, '', `/support?ticket=${encodeURIComponent(result.id)}#token=${encodeURIComponent(result.token)}`)
        setTicketAccess({ id: result.id, token: result.token })
      }
      if (category === 'compromised_account' && user && supabase) {
        const { data } = await supabase.auth.getSession()
        if (data.session?.access_token) {
          try {
            await secureAccount(data.session.access_token, message.slice(0, 1000))
            setSecureNotice('Your account was locked immediately. Check your email to recover access, or continue this support conversation.')
          } catch (problem) {
            setSecureNotice(`Your report was received, but the automatic lock could not finish: ${problem.message}`)
          }
        }
      }
      setSent(true)
    } catch (problem) {
      setError(problem.message)
    } finally {
      setBusy(false)
    }
  }

  return <main className="support-shell">
    <header className="support-topbar"><Brand /><Link to={user ? '/applications' : '/auth'}>← Back</Link></header>
    <section className="support-card">
      <p className="form-kicker">Career OS support</p>
      <h1>How can we help?</h1>
      {ticketAccess && ticket ? <div className="support-conversation">
        <p className="form-kicker">Private support conversation</p>
        <h2>{ticket.subject}</h2>
        <p>Status: {ticket.status.replaceAll('_', ' ')}</p>
        {secureNotice && <p role="status">{secureNotice}</p>}
        <p><strong>Save this page link.</strong> You need it to read replies and send more details.</p>
        <small role="status">{connection}</small>
        <button type="button" className="secondary-button" onClick={() => navigator.clipboard.writeText(window.location.href)}>Copy private link</button>
        <button type="button" className="secondary-button" onClick={refreshTicket}>Refresh messages</button>
        <TicketConversation messages={ticket.messages} viewer="user" access={ticketAccess}
          receipts={receipts} reportReceipt={reportReceipt} typing={peerTyping && ticket.status !== 'closed'} />
        {ticket.status !== 'closed' && <form className="support-form" onSubmit={async (event) => {
          event.preventDefault(); reportTyping(false); setBusy(true); setError('')
          try { await replyToTicket(ticketAccess.id, ticketAccess.token, reply); setReply(''); refreshTicket() }
          catch (problem) { setError(problem.message) }
          finally { setBusy(false) }
        }}><label htmlFor="support-reply">Reply to support</label><textarea id="support-reply" minLength="1" maxLength="4000" required value={reply}
          onBlur={() => reportTyping(false)} onChange={({ target }) => { setReply(target.value); reportTyping(Boolean(target.value.trim())) }} /><button className="primary-button" disabled={busy}>Send reply</button></form>}
        {error && <p className="error-message" role="alert">{error}</p>}
      </div> : sent ? <div className="support-success" role="status">
        <h2>Request received</h2>
        <p>{secureNotice || 'We’ll review your message. Save the private ticket link in your address bar to return to this conversation.'}</p>
        <Link to="/auth">Return to sign in</Link>
      </div> : <>
        <p>For a locked account, possible compromise, a ban appeal, or another problem, send a request below. A report from a signed-in account locks that account immediately. Public reports are reviewed before any account action.</p>
        <form className="support-form" onSubmit={submit}>
          <label htmlFor="support-email">Account email</label>
          <input id="support-email" type="email" autoComplete="email" required maxLength="254" value={email} onChange={(event) => setEmail(event.target.value)} />
          <label htmlFor="support-category">What do you need help with?</label>
          <select id="support-category" value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="account_access">Locked account or sign-in</option>
            <option value="compromised_account">I think someone accessed my account</option>
            <option value="appeal">Appeal a ban</option>
            <option value="general">Something else</option>
          </select>
          <label htmlFor="support-subject">Subject</label>
          <input id="support-subject" required minLength="5" maxLength="160" value={subject} onChange={(event) => setSubject(event.target.value)} />
          <label htmlFor="support-message">Tell us what happened</label>
          <textarea id="support-message" required minLength="20" maxLength="4000" rows="6" value={message} onChange={(event) => setMessage(event.target.value)} />
          <label className="support-honeypot" aria-hidden="true">Website<input tabIndex="-1" autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} /></label>
          {error && <p className="error-message" role="alert">{error}</p>}
          <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send support request'}</button>
        </form>
      </>}
    </section>
  </main>
}

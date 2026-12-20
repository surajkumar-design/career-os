import { useState } from 'react'
import { Link } from 'react-router-dom'
import Brand from '../../components/Brand'
import { submitSupportRequest } from './supportService'
import './support.css'

export default function SupportPage({ user }) {
  const [email, setEmail] = useState(user?.email || '')
  const [category, setCategory] = useState('account_access')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await submitSupportRequest({ email, category, subject, message, website })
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
      {sent ? <div className="support-success" role="status">
        <h2>Request received</h2>
        <p>We’ll review your message. If this is about account access, use the email address registered to your Career OS account so we can identify it. We may ask you to verify ownership before restoring access.</p>
        <Link to="/auth">Return to sign in</Link>
      </div> : <>
        <p>For a locked account, a ban appeal, or another problem, send a request below. A support request does not unlock an account automatically.</p>
        <form className="support-form" onSubmit={submit}>
          <label htmlFor="support-email">Account email</label>
          <input id="support-email" type="email" autoComplete="email" required maxLength="254" value={email} onChange={(event) => setEmail(event.target.value)} />
          <label htmlFor="support-category">What do you need help with?</label>
          <select id="support-category" value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="account_access">Locked account or sign-in</option>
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

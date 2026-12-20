import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Brand from '../../components/Brand'
import PasswordVisibilityToggle from '../../components/PasswordVisibilityToggle'
import { adminService } from './adminService'
import { adminSupabase } from './adminSupabaseClient'
import './admin.css'

export default function AdminLoginPage() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    if (!adminSupabase) {
      setError('Supabase is not configured. Check the frontend environment settings.')
      return
    }
    setBusy(true)
    try {
      const { data, error: signInError } = await adminSupabase.auth.signInWithPassword({ email: email.trim(), password })
      if (signInError) throw signInError
      try {
        await adminService.check()
      } catch (accessError) {
        await adminSupabase.auth.signOut({ scope: 'local' })
        throw new Error(accessError.message === 'Admin access is required.'
          ? 'This account is not enabled for administrator access.'
          : accessError.message || 'Could not verify administrator access.', { cause: accessError })
      }
      window.sessionStorage.setItem('career-os-admin-access', data.user.id)
      navigate('/admin', { replace: true })
    } catch (signInError) {
      setError(signInError.message || 'Administrator sign-in failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return <main className="admin-login-shell">
    <section className="admin-login-brand-panel">
      <Brand />
      <div className="admin-login-brand-copy"><span>CAREER OS · OPERATIONS</span><h1>Keep the workspace<br/>running smoothly.</h1><p>Manage access, service controls, and platform activity from one place.</p></div>
      <small>Administrator access</small>
    </section>
    <section className="admin-login-main">
      <div className="admin-login-card">
        <p className="form-kicker">ADMINISTRATOR PORTAL</p>
        <h2>Admin sign in</h2>
        <p className="admin-login-description">Sign in with your administrator account to continue.</p>
        {error && <p className="admin-message is-error" role="alert">{error}</p>}
        <form onSubmit={handleSubmit} className="admin-login-form">
          <label htmlFor="admin-email">Email address</label>
          <input id="admin-email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
          <label htmlFor="admin-password">Password</label>
          <div className="admin-password-wrap">
            <input id="admin-password" type={passwordVisible ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
            <PasswordVisibilityToggle visible={passwordVisible} onToggle={() => setPasswordVisible((value) => !value)} label="password" />
          </div>
          <button className="admin-button admin-login-submit" type="submit" disabled={busy}>{busy ? 'Verifying access…' : 'Sign in to admin'}</button>
        </form>
        <Link className="admin-login-back" to="/auth">← Return to Career OS sign in</Link>
      </div>
      <footer>Career OS Admin · Authorized access only</footer>
    </section>
  </main>
}

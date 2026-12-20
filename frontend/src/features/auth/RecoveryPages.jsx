import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Brand from '../../components/Brand'
import PasswordVisibilityToggle from '../../components/PasswordVisibilityToggle'
import './auth.css'

function RecoveryLayout({ eyebrow, title, description, children }) {
  return (
    <main className="page-shell">
      <header className="topbar">
        <Brand />
        <span className="topbar-note">Your next chapter starts here</span>
      </header>
      <section className="auth-layout recovery-layout" aria-label={title}>
        <div className="intro-panel">
          <div className="eyebrow"><span className="eyebrow-dot" /> {eyebrow}</div>
          <h1>Keep your next move <em>yours.</em></h1>
          <p className="intro-copy">A secure link will help you get back to your Career OS workspace.</p>
          <div className="recovery-assurance"><span aria-hidden="true">⌑</span><p>Your account stays protected. Reset links expire after one hour.</p></div>
        </div>
        <div className="form-panel">
          <div className="form-heading">
            <p className="form-kicker">Career OS account</p>
            <h2>{title}</h2>
            <p className="form-description">{description}</p>
          </div>
          {children}
        </div>
      </section>
      <footer className="page-footer"><span>© {new Date().getFullYear()} Career OS</span><span>One step at a time.</span></footer>
    </main>
  )
}

export function ForgotPasswordPage({ auth }) {
  const location = useLocation()
  const [email, setEmail] = useState(location.state?.email ?? '')

  const handleSubmit = (event) => {
    event.preventDefault()
    auth.requestPasswordReset(email)
  }

  return (
    <RecoveryLayout
      eyebrow="Account recovery"
      title="Forgot your password?"
      description="Enter your account email and we’ll send you a secure link to choose a new password."
    >
      {!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ? (
        <div className="config-message" role="alert">
          <strong>Connect your Supabase project</strong>
          <span>Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> to <code>frontend/.env.local</code>, then restart the dev server.</span>
        </div>
      ) : (
        <form className="auth-form" onSubmit={handleSubmit}>
          <label htmlFor="recovery-email">Email address</label>
          <div className="input-wrap">
            <span className="input-icon" aria-hidden="true">✉</span>
            <input id="recovery-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => { setEmail(event.target.value); auth.clearMessages() }} required />
          </div>
          {auth.notice && <p className="notice" role="status">{auth.notice}</p>}
          {auth.error && <p className="error-message" role="alert">{auth.error}</p>}
          <button className="submit-button" type="submit" disabled={auth.busy}>
            {auth.busy ? 'Sending reset link…' : 'Send reset link'}
            {!auth.busy && <span aria-hidden="true">→</span>}
          </button>
          <Link className="auth-back-link" to="/auth" state={{ email }}>Back to sign in</Link>
        </form>
      )}
    </RecoveryLayout>
  )
}

export function ResetPasswordPage({ auth, waiting, onInvalidLink }) {
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [confirmPasswordVisible, setConfirmPasswordVisible] = useState(false)
  const [localError, setLocalError] = useState('')

  useEffect(() => {
    if (!waiting) return undefined
    const timeout = window.setTimeout(onInvalidLink, 10000)
    return () => window.clearTimeout(timeout)
  }, [waiting, onInvalidLink])

  const handleSubmit = async (event) => {
    event.preventDefault()
    setLocalError('')
    if (password !== confirmPassword) {
      setLocalError('The passwords do not match.')
      return
    }

    try {
      await auth.updatePassword(password)
      navigate('/auth', { replace: true, state: { authNotice: 'Your password has been updated. Sign in with your new password.' } })
    } catch (error) {
      setLocalError(error.message || 'Could not update your password. Please try again.')
    }
  }

  return (
    <RecoveryLayout
      eyebrow="Secure password reset"
      title="Choose a new password."
      description="Use at least 6 characters. You’ll sign in with this password next time."
    >
      {waiting ? (
        <p className="notice recovery-wait" role="status">Validating your secure reset link…</p>
      ) : (
        <form className="auth-form" onSubmit={handleSubmit}>
          <label htmlFor="new-password">New password</label>
          <div className="input-wrap has-password-toggle">
            <span className="input-icon lock-icon" aria-hidden="true">▣</span>
            <input id="new-password" type={passwordVisible ? 'text' : 'password'} autoComplete="new-password" placeholder="At least 6 characters" minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} required />
            <PasswordVisibilityToggle visible={passwordVisible} onToggle={() => setPasswordVisible((value) => !value)} label="new password" />
          </div>
          <label htmlFor="confirm-password">Confirm new password</label>
          <div className="input-wrap has-password-toggle">
            <span className="input-icon lock-icon" aria-hidden="true">▣</span>
            <input id="confirm-password" type={confirmPasswordVisible ? 'text' : 'password'} autoComplete="new-password" placeholder="Enter the password again" minLength={6} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
            <PasswordVisibilityToggle visible={confirmPasswordVisible} onToggle={() => setConfirmPasswordVisible((value) => !value)} label="confirmation password" />
          </div>
          {(localError || auth.error) && <p className="error-message" role="alert">{localError || auth.error}</p>}
          <button className="submit-button" type="submit" disabled={auth.busy}>
            {auth.busy ? 'Updating password…' : 'Update password'}
            {!auth.busy && <span aria-hidden="true">→</span>}
          </button>
        </form>
      )}
    </RecoveryLayout>
  )
}

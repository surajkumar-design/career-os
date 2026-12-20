import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import Brand from '../../components/Brand'
import PasswordVisibilityToggle from '../../components/PasswordVisibilityToggle'
import './auth.css'

export default function AuthPage({ auth }) {
  const supabaseConfigured = Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)
  const [mode, setMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordVisible, setPasswordVisible] = useState(false)
  const location = useLocation()
  const routeNotice = location.state?.authNotice

  const chooseMode = (nextMode) => {
    setMode(nextMode)
    auth.clearMessages()
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    auth.authenticate({ mode, email, password })
  }

  const handleGoogleSignIn = () => {
    auth.signInWithGoogle(location.state?.from)
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <Brand />
        <span className="topbar-note">Your next chapter starts here</span>
      </header>
      <section className="auth-layout" aria-label="Account access">
        <div className="intro-panel">
          <div className="eyebrow"><span className="eyebrow-dot" /> A clearer path forward</div>
          <h1>Make your next move <em>count.</em></h1>
          <p className="intro-copy">A thoughtful space to organize your goals, build momentum, and shape a career that feels like yours.</p>
          <div className="path-card" aria-hidden="true">
            <div className="path-card-top"><span>Your path, at a glance</span><span className="sparkle">✳</span></div>
            <div className="path-line"><span className="path-node complete">✓</span><span className="path-label">Know where you are</span><span className="path-state">DONE</span></div>
            <div className="path-line"><span className="path-node active">02</span><span className="path-label">Choose what’s next</span><span className="path-state current">IN FOCUS</span></div>
            <div className="path-line"><span className="path-node">03</span><span className="path-label muted">Make it happen</span><span className="path-state">UP NEXT</span></div>
            <div className="path-progress"><span /></div>
            <div className="path-foot"><span>Small steps add up.</span><span>01 / 03</span></div>
          </div>
          <div className="quote-mark">“</div>
          <p className="aside-note">You don’t need the whole plan today.<br />Just a place to begin.</p>
        </div>
        <div className="form-panel">
          <div className="form-heading">
            <p className="form-kicker">A little space for what’s next</p>
            <h2>{mode === 'signup' ? 'Create your account.' : 'Good to have you back.'}</h2>
            <p className="form-description">{mode === 'signup' ? 'Start building a career that fits.' : 'Pick up where your career journey left off.'}</p>
          </div>
          <div className="mode-switch" role="group" aria-label="Account type">
            <button type="button" aria-pressed={mode === 'signin'} className={mode === 'signin' ? 'selected' : ''} onClick={() => chooseMode('signin')}>Sign in</button>
            <button type="button" aria-pressed={mode === 'signup'} className={mode === 'signup' ? 'selected' : ''} onClick={() => chooseMode('signup')}>Create account</button>
          </div>
          {!supabaseConfigured ? (
            <div className="config-message" role="alert">
              <strong>Connect your Supabase project</strong>
              <span>Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> to <code>frontend/.env.local</code>, then restart the dev server.</span>
            </div>
          ) : (
            <form className="auth-form" onSubmit={handleSubmit}>
              <label htmlFor="email">Email address</label>
              <div className="input-wrap">
                <span className="input-icon" aria-hidden="true">✉</span>
                <input id="email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required />
              </div>
              <div className="label-row">
                <label htmlFor="password">Password</label>
                {mode === 'signup'
                  ? <span className="field-hint">At least 6 characters</span>
                  : <Link className="auth-inline-link" to="/forgot-password" state={{ email }}>Forgot password?</Link>}
              </div>
              <div className="input-wrap has-password-toggle">
                <span className="input-icon lock-icon" aria-hidden="true">▣</span>
                <input id="password" type={passwordVisible ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} placeholder="Enter your password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={mode === 'signup' ? 6 : undefined} required />
                <PasswordVisibilityToggle visible={passwordVisible} onToggle={() => setPasswordVisible((value) => !value)} label="password" />
              </div>
              {(auth.notice || routeNotice) && <p className="notice" role="status">{auth.notice || routeNotice}</p>}
              {auth.error && <p className="error-message" role="alert">{auth.error}</p>}
              <button className="submit-button" type="submit" disabled={auth.busy}>
                {auth.busy ? (mode === 'signup' ? 'Creating account…' : 'Signing in…') : (mode === 'signup' ? 'Create your account' : 'Sign in to Career OS')}
                {!auth.busy && <span aria-hidden="true">→</span>}
              </button>
            </form>
          )}
          {supabaseConfigured && (
            <div className="google-signin">
              <div className="social-divider"><span>or continue with</span></div>
              <button className="google-signin-button" type="button" onClick={handleGoogleSignIn} disabled={auth.busy}>
                <img src="/google-g-logo.png" width="20" height="20" alt="" aria-hidden="true" />
                <span>Continue with Google</span>
              </button>
            </div>
          )}
          <p className="auth-support-link">Trouble accessing your account? <Link to="/support">Contact support</Link></p>
          <p className="privacy-note"><span aria-hidden="true">⌑</span> Your information stays private and secure.</p>
        </div>
      </section>
      <footer className="page-footer"><span>© {new Date().getFullYear()} Career OS</span><span>One step at a time.</span></footer>
    </main>
  )
}

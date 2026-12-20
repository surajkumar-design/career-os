import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Brand from '../../components/Brand'
import { supabase } from '../../supabaseClient'
import { completeRecovery, getRecoveryChallenge, recoveryStorageKey, saveRecoveryChallenge, startRecovery } from './supportService'
import './support.css'

export default function AccountRecoveryPage() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [challenge, setChallenge] = useState(getRecoveryChallenge)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const requestLink = async (event) => {
    event.preventDefault(); setBusy(true); setError('')
    try {
      if (!supabase) throw new Error('Sign-in is unavailable right now.')
      const result = await startRecovery(email)
      saveRecoveryChallenge(result.challenge_id)
      setChallenge(result.challenge_id)
      const { error: authError } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/auth/callback` },
      })
      if (authError) throw authError
      setNotice('If this email belongs to an account, open the new sign-in link we sent. Return here after signing in to complete recovery.')
    } catch (problem) { setError(problem.message) }
    finally { setBusy(false) }
  }

  const requestGoogle = async () => {
    setBusy(true); setError('')
    try {
      if (!supabase) throw new Error('Sign-in is unavailable right now.')
      if (!email) throw new Error('Enter your registered email first.')
      const result = await startRecovery(email)
      saveRecoveryChallenge(result.challenge_id)
      setChallenge(result.challenge_id)
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: 'google', options: { redirectTo: `${window.location.origin}/auth/callback`, queryParams: { prompt: 'select_account' } },
      })
      if (authError) throw authError
    } catch (problem) { setError(problem.message); setBusy(false) }
  }

  const finish = async () => {
    setBusy(true); setError('')
    try {
      const { data, error: sessionError } = await supabase.auth.getSession()
      if (sessionError || !data.session?.access_token) throw new Error('Open the fresh sign-in link from your email first.')
      await completeRecovery(data.session.access_token, challenge)
      window.localStorage.removeItem(recoveryStorageKey)
      navigate('/applications', { replace: true })
    } catch (problem) { setError(problem.message) }
    finally { setBusy(false) }
  }

  return <main className="support-shell">
    <header className="support-topbar"><Brand /><Link to="/support">Contact support</Link></header>
    <section className="support-card">
      <p className="form-kicker">Account recovery</p><h1>Unlock your account</h1>
      <p>Use the registered email address and sign in again with an email link or Google. This only works for locked accounts; banned accounts must use a support appeal.</p>
      <form className="support-form" onSubmit={requestLink}>
        <label htmlFor="recovery-email">Account email</label>
        <input id="recovery-email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
        <button className="primary-button" disabled={busy}>{busy ? 'Please wait…' : 'Send email recovery link'}</button>
      </form>
      <button className="secondary-button" type="button" disabled={busy || !email} onClick={requestGoogle}>Recover with Google</button>
      <div className="support-form">
        <label htmlFor="recovery-id">Recovery request ID</label>
        <input id="recovery-id" value={challenge} onChange={(event) => { setChallenge(event.target.value); saveRecoveryChallenge(event.target.value) }} placeholder="Paste the ID if you opened the email on another device" />
        <button className="primary-button" type="button" disabled={busy || !challenge} onClick={finish}>I signed in again — unlock account</button>
      </div>
      <button className="secondary-button" type="button" onClick={() => { window.localStorage.removeItem(recoveryStorageKey); navigate('/auth') }}>Cancel recovery</button>
      {notice && <p role="status">{notice}</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
    </section>
  </main>
}

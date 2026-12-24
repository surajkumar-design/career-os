import ConnectedApps from '../schedule/ConnectedApps'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../../supabaseClient'
import { dateLabel } from '../../lib/dateLabel'
import { usePreferences } from './preferences'
import Icon from '../dashboard/Icon'
import './settings.css'

import { sections } from './sections'

const profileFields = [
  ['display_name', 'Full name', 'text', 80, 'name'],
  ['headline', 'Professional headline', 'text', 150, 'organization-title'],
  ['location', 'Location', 'text', 100, 'address-level2'],
  ['phone', 'Contact phone', 'tel', 32, 'tel'],
  ['linkedin', 'LinkedIn URL', 'url', 500],
  ['github', 'GitHub URL', 'url', 500],
  ['portfolio', 'Portfolio URL', 'url', 500],
]

function Profile({ settings, user }) {
  return <>
    <div className="pref-identity"><span>{(settings.display_name || user.email || 'C').slice(0, 1).toUpperCase()}</span>
      <div><strong>{settings.display_name || 'Your profile'}</strong><small>{user.email}</small></div>
    </div>
    <div className="pref-fields">{profileFields.map(([key, title, type, max, auto]) =>
      <label key={key}>{title}<input type={type} name={key} defaultValue={settings[key] ?? ''} maxLength={max}
        autoComplete={auto || 'off'} placeholder={type === 'url' ? 'https://' : undefined}
        pattern={type === 'url' ? 'https?://.+' : undefined} /></label>)}</div>
    <p>Your contact phone is for your profile only. Manage your sign-in email under Account &amp; security.</p>
  </>
}

function Security({ user, auth }) {
  const [status, setStatus] = useState({})
  async function run(key, action, message) {
    setStatus({ pending: key })
    try {
      const { error } = await action()
      if (error) throw error
      setStatus({ message })
    } catch (error) {
      setStatus({ error: error.message || 'Could not complete the request.' })
    }
  }
  const busy = Boolean(status.pending)
  function changeEmail(event) {
    event.preventDefault()
    const email = event.currentTarget.elements.email.value.trim()
    if (email.toLowerCase() === user.email?.toLowerCase()) return setStatus({ error: 'Enter a different email address.' })
    if (!window.confirm('Request a sign-in email change to ' + email + '?')) return
    run('email', () => supabase.auth.updateUser({ email }), 'Check both inboxes for confirmation instructions.')
  }
  return <>
    <dl className="pref-info">
      <dt>Sign-in email</dt><dd>{user.email} ({user.email_confirmed_at ? 'Verified' : 'Unverified'})</dd>
      <dt>Sign-in methods</dt><dd>{user.app_metadata?.providers?.join(', ') || user.app_metadata?.provider || 'Email'}</dd>
      <dt>Account created</dt><dd>{dateLabel(user.created_at)}</dd>
      <dt>Last sign-in</dt><dd>{dateLabel(user.last_sign_in_at)}</dd>
    </dl>
    <form onSubmit={changeEmail} className="pref-inline">
      <label>New sign-in email<input name="email" type="email" required autoComplete="off" /></label>
      <button className="ws-primary" disabled={busy}>{status.pending === 'email' ? 'Requesting...' : 'Change email'}</button>
    </form>
    <div className="pref-item"><div><strong>Password</strong><p>Send a reset link to your current sign-in email.</p></div>
      <button className="secondary-button" disabled={busy || !user.email} onClick={() =>
        run('password', () => supabase.auth.resetPasswordForEmail(user.email, { redirectTo: window.location.origin + '/reset-password' }),
          'Check your inbox for the password reset link.')}>{status.pending === 'password' ? 'Sending...' : 'Send reset link'}</button>
    </div>
    <div className="pref-item"><div><strong>Other sessions</strong><p>Keep this session and sign out on other devices.</p></div>
      <button className="secondary-button" disabled={busy} onClick={() => {
        if (window.confirm('Sign out of all other sessions?')) run('others', () => supabase.auth.signOut({ scope: 'others' }),
          'Other sessions will end when their current access tokens expire.')
      }}>Sign out elsewhere</button>
    </div>
    <button className="ws-link" disabled={busy} onClick={() => {
      if (window.confirm('Sign out of all sessions, including this one?')) auth.signOut()
    }}>Sign out everywhere</button>
    {status.message && <p role="status">{status.message}</p>}
    {status.error && <p role="alert">{status.error}</p>}
  </>
}

function Toggle({ name, enabled, title, children }) {
  return <label className="pref-item"><span><strong>{title}</strong><small>{children}</small></span>
    <input type="checkbox" role="switch" name={name} defaultChecked={enabled} /></label>
}

function Appearance({ settings }) {
  return <>
    <fieldset><legend>Workspace theme</legend>
      <div className="pref-themes">{['light', 'dark', 'system'].map(theme =>
        <label key={theme}><input type="radio" name="theme" value={theme} defaultChecked={settings.theme === theme} />
          <Icon name={theme === 'light' ? 'sun' : theme === 'dark' ? 'moon' : 'dashboard'} />{theme}</label>)}</div>
    </fieldset>
    <Toggle name="collapsed" enabled={settings.collapsed} title="Compact sidebar">Show only icons on desktop.</Toggle>
    <label>Applications per page<select name="page_size" defaultValue={settings.page_size}>
      {[10, 15, 25, 50, 100].map(n => <option key={n}>{n}</option>)}</select></label>
  </>
}

function Notifications({ settings }) {
  return <>
    <Toggle name="reminder_alerts" enabled={settings.reminder_alerts} title="Interview and follow-up reminders">
      Show upcoming interviews and due follow-ups in Notifications and on the bell.
    </Toggle>
    <Toggle name="support_email" enabled={settings.support_email} title="Support reply emails">
      Email me about unread replies after 15 minutes for tickets using my verified account email.
    </Toggle>
    <Toggle name="usage_alerts" enabled={settings.usage_alerts} title="AI usage alerts">
      Show an in-app alert when either daily allowance reaches 80%.
    </Toggle>
    <p>Account security and recovery messages stay enabled.</p>
  </>
}

function Allowance({ usage, refresh }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  if (usage === null) return <p role="status">Loading usage...</p>
  if (!usage) return <p role="alert">Could not load usage. <button className="ws-link" type="button" onClick={refresh}>Retry</button></p>
  const seconds = Math.max(0, Math.ceil((Date.parse(usage.reset_at) - now) / 1000))
  return <div className="pref-usage">
    {[
      ['Interviews started', usage.starts, usage.start_limit],
      ['AI requests', usage.requests, usage.request_limit],
    ].map(([label, used, limit]) => <div key={label}>
      <strong>{label}</strong><span>{used} of {limit} used</span>
      <progress value={Math.min(used, limit)} max={limit} aria-label={label} />
      <small>{Math.max(0, limit - used)} remaining</small>
    </div>)}
    <p>Resets in {Math.floor(seconds / 3600)}h {Math.floor(seconds / 60) % 60}m {seconds % 60}s at midnight UTC.</p>
    <p>One full interview uses one start and six requests. Failed attempts can count. Shared budget and short-term limits also apply.</p>
    <button type="button" className="ws-link" onClick={refresh}>Refresh usage</button>
  </div>
}

function PreferenceForm({ tab, user, allowance }) {
  const { settings, saving, saveSettings, failed } = usePreferences()
  const [message, setMessage] = useState(null)
  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const data = Object.fromEntries(new FormData(form))
    for (const key of Object.keys(data)) data[key] = data[key].trim()
    for (const field of form.querySelectorAll('input[type=checkbox]')) data[field.name] = field.checked
    if (data.page_size) data.page_size = Number(data.page_size)
    try {
      setMessage(null)
      await saveSettings(data)
      setMessage({ text: 'Changes saved.' })
    } catch (error) { setMessage({ text: error.message, error: true }) }
  }
  return <form onSubmit={submit} onChange={() => setMessage(null)}>
    <fieldset disabled={saving || failed} key={tab === 'appearance' ? [settings.theme, settings.collapsed, settings.page_size].join('-') : tab}>
      {tab === 'profile' && <Profile settings={settings} user={user} />}
      {tab === 'appearance' && <Appearance settings={settings} />}
      {tab === 'notifications' && <Notifications settings={settings} />}
      {tab === 'usage' && <>
        <Allowance {...allowance} />
        <label>Default interview type<select name="interview_focus" defaultValue={settings.interview_focus}>
          <option value="behavioral">Behavioral</option><option value="role_specific">Role specific</option>
        </select></label>
      </>}
    </fieldset>
    <footer>{message && <p role={message.error ? 'alert' : 'status'}>{message.text}</p>}
      <button className="ws-primary" disabled={saving || failed}>{saving ? 'Saving...' : 'Save changes'}</button></footer>
  </form>
}

export default function SettingsPage({ user, auth, allowance, schedule }) {
  const [params, setParams] = useSearchParams()
  const tab = Object.hasOwn(sections, params.get('tab')) ? params.get('tab') : 'profile'
  return <div className="pref-layout">
    <nav aria-label="Settings sections">
      {Object.entries(sections).map(([id, [title, icon]]) =>
        <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setParams({ tab: id })}>
          <Icon name={icon} />{title}
        </button>)}
    </nav>
    <section className="ws-card pref-panel"><h2>{sections[tab][0]}</h2>
      {tab === 'connected' ? <ConnectedApps schedule={schedule} /> : tab === 'security' ? <Security user={user} auth={auth} /> :
        <PreferenceForm key={tab} tab={tab} user={user} allowance={allowance} />}
    </section>
  </div>
}

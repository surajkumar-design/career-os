import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useDispatch, useSelector } from 'react-redux'
import Brand from '../../components/Brand'
import AdminUsers from './AdminUsers'
import AdminSupport from './AdminSupport'
import { adminError, adminNotice, loadAdminSection, selectAdminSection, verifyAdmin } from './adminSlice'
import { adminService } from './adminService'
import { adminSupabase } from './adminSupabaseClient'
import './admin.css'

const modules = [
  ['overview', 'Overview', '⌂'], ['users', 'Users', '♙'], ['support', 'Support', '✉'],
  ['features', 'Feature flags', '◈'], ['settings', 'Service settings', '⚙'],
  ['usage', 'AI usage', '✳'], ['audit', 'Audit log', '≋'],
]
const labels = { users: 'User management', support: 'Support requests', features: 'Feature flags', settings: 'Service settings', usage: 'AI usage', audit: 'Audit history' }
const dateLabel = (value) => value ? new Date(value).toLocaleString() : '—'

export default function AdminPage({ adminUser }) {
  const dispatch = useDispatch()
  const navigate = useNavigate()
  const { isAdmin, verifying, section, data, loading, error, notice } = useSelector((state) => state.admin)
  const [search, setSearch] = useState('')
  const [limitDraft, setLimitDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  useEffect(() => { dispatch(verifyAdmin()) }, [dispatch])
  useEffect(() => { if (isAdmin) dispatch(loadAdminSection({ section })) }, [dispatch, isAdmin, section])
  const maintenance = data.settings?.find((row) => row.setting_key === 'maintenance_mode')?.value === true
  const limit = limitDraft === ''
    ? Number(data.settings?.find((row) => row.setting_key === 'interview_requests_per_10_minutes')?.value ?? 12)
    : Number(limitDraft)

  const refresh = useCallback(() => dispatch(loadAdminSection({ section, search })), [dispatch, section, search])
  const run = useCallback(async (operation, successMessage) => {
    setSaving(true)
    try { await operation(); dispatch(adminNotice(successMessage)); refresh(); return true }
    catch (problem) { dispatch(adminError(problem.message || 'The change could not be saved.')); return false }
    finally { setSaving(false) }
  }, [dispatch, refresh])
  const signOutAdmin = useCallback(async () => {
    setSigningOut(true)
    window.sessionStorage.removeItem('career-os-admin-access')
    try { await adminSupabase?.auth.signOut({ scope: 'local' }) }
    catch { /* The local admin marker is removed even if sign-out returns an API error. */ }
    finally { navigate('/admin/login', { replace: true }) }
  }, [navigate])

  const content = useMemo(() => {
    if (section === 'overview') {
      const stats = data.overview || {}
      return <div className="admin-stat-grid">
        {[["Registered users", stats.users, 'Accounts in Supabase Auth'], ["Applications", stats.applications, 'Saved job applications'], ["Open support", stats.open_support_requests, 'Requests awaiting action'], ["AI requests", stats.ai_requests_30_days, 'Last 30 days'], ["AI errors", stats.ai_errors_30_days, 'Last 30 days']].map(([title, value, hint]) => <article className="admin-stat" key={title}><span>{title}</span><strong>{value ?? '—'}</strong><small>{hint}</small></article>)}
      </div>
    }
    if (section === 'users') return <AdminUsers users={data.users} search={search} setSearch={setSearch} onSearch={() => dispatch(loadAdminSection({ section, search }))} onPage={(page) => dispatch(loadAdminSection({ section, search, page }))} refresh={refresh} />
    if (section === 'support') return <AdminSupport requests={data.support ?? []} run={run} saving={saving} refresh={refresh} />
    if (section === 'features') return <div className="admin-record-list">{(data.features ?? []).map((feature) => <article className="admin-record" key={feature.flag_key}><div><strong>{feature.flag_key.replaceAll('_', ' ')}</strong><p>{feature.description}</p></div><button className={'admin-toggle ' + (feature.enabled ? 'is-on' : '')} role="switch" aria-checked={feature.enabled} aria-label={`Toggle ${feature.flag_key}`} disabled={saving} onClick={() => run(() => adminService.setFeature(feature.flag_key, !feature.enabled), 'Feature flag saved.')}>{feature.enabled ? 'Enabled' : 'Disabled'}</button></article>)}{!data.features?.length && <p className="admin-empty">No feature flags configured.</p>}</div>
    if (section === 'settings') return <div className="admin-settings"><article className="admin-record"><div><strong>Maintenance mode</strong><p>Pause interactive product API features while leaving health checks and admin access available.</p></div><button className={'admin-toggle ' + (maintenance ? 'is-on' : '')} role="switch" aria-checked={maintenance} onClick={() => run(() => adminService.updateSettings({ maintenance_mode: !maintenance }), 'Maintenance setting saved.')}>{maintenance ? 'On' : 'Off'}</button></article><article className="admin-record"><div><strong>Mock interview request limit</strong><p>Maximum requests per user in a rolling ten minute window.</p></div><div className="admin-inline-setting"><input type="number" min="1" max="120" value={limit} onChange={(event) => setLimitDraft(event.target.value)}/><button className="admin-button" disabled={saving} onClick={() => run(() => adminService.updateSettings({ interview_requests_per_10_minutes: limit }), 'Request limit saved.')}>Save</button></div></article></div>
    if (section === 'usage') return <div className="admin-table-wrap"><table><thead><tr><th>Feature</th><th>User ID</th><th>Model</th><th>Result</th><th>Input tokens</th><th>Output tokens</th><th>Duration</th><th>Time</th></tr></thead><tbody>{(data.usage ?? []).map((row) => <tr key={row.id}><td>{row.feature}</td><td>{row.user_id || '—'}</td><td>{row.model}</td><td><span className={'admin-pill ' + (row.status === 'error' ? 'is-alert' : '')}>{row.status}</span></td><td>{row.input_tokens}</td><td>{row.output_tokens}</td><td>{row.duration_ms} ms</td><td>{dateLabel(row.created_at)}</td></tr>)}</tbody></table>{!data.usage?.length && <p className="admin-empty">AI request records will appear here once usage logging is enabled.</p>}</div>
    return <div className="admin-table-wrap"><table><thead><tr><th>Action</th><th>Actor</th><th>Target</th><th>Details</th><th>Time</th></tr></thead><tbody>{(data.audit ?? []).map((row) => <tr key={row.id}><td>{row.action}</td><td>{row.actor_user_id || '—'}</td><td>{row.target_type} {row.target_id}</td><td><code>{JSON.stringify(row.details)}</code></td><td>{dateLabel(row.created_at)}</td></tr>)}</tbody></table>{!data.audit?.length && <p className="admin-empty">Admin actions will be recorded here.</p>}</div>
  }, [section, data, search, dispatch, run, refresh, saving, maintenance, limit])

  if (verifying) return <main className="loading-screen">Checking administrator access…</main>
  if (!isAdmin) return <Navigate to="/admin/login" replace />

  return <main className="admin-shell">
    <aside className="admin-sidebar"><Brand/><div className="admin-side-label">WORKSPACE</div><nav aria-label="Admin modules">{modules.map(([key, label, icon]) => <button key={key} className={section === key ? 'is-active' : ''} onClick={() => dispatch(selectAdminSection(key))}><span>{icon}</span>{label}</button>)}</nav><div className="admin-back-link">Administrator portal</div></aside>
    <section className="admin-main"><header className="admin-topbar"><div><span>Career OS</span><b>/</b><span>Administration</span></div><div className="admin-account"><span>{adminUser?.email}</span><button className="admin-button admin-button-quiet" onClick={signOutAdmin} disabled={signingOut}>{signingOut ? 'Signing out…' : 'Sign out'}</button></div></header>
      <div className="admin-content"><div className="admin-heading"><div><p className="form-kicker">CONTROL CENTER</p><h1>{section === 'overview' ? 'Admin overview' : labels[section]}</h1><p>Manage Career OS operations and access.</p></div><button className="admin-button admin-button-quiet" onClick={refresh} disabled={loading}>↻ Refresh</button></div>
        {error && <p className="admin-message is-error" role="alert">{error}</p>}{notice && <p className="admin-message" role="status">{notice}</p>}{loading && !data[section] ? <div className="admin-empty">Loading {section}…</div> : content}
      </div>
    </section>
  </main>
}

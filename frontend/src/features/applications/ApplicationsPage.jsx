import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Brand from '../../components/Brand'
import ApplicationForm from './ApplicationForm'
import { applicationStatuses } from './applicationService'
import { useApplications } from './useApplications'
import { adminService } from '../admin/adminService'
import './applications.css'

const ApplicationCard = memo(function ApplicationCard({ application, onEdit, onDelete }) {
  const status = applicationStatuses.find((item) => item.value === application.status)
  return (
    <article className="application-card">
      <div className="application-card-main">
        <div className="application-company-mark" aria-hidden="true">{application.company.slice(0, 1).toUpperCase()}</div>
        <div className="application-info">
          <div className="application-title-row">
            <h3>{application.role}</h3>
            <span className={'status-pill status-' + application.status}>{status?.label ?? application.status}</span>
          </div>
          <p className="application-company">{application.company}{application.location ? ' · ' + application.location : ''}</p>
          <div className="application-meta">
            {application.applied_at && <span>Applied {new Date(application.applied_at + 'T00:00:00').toLocaleDateString()}</span>}
            {application.job_url && <a href={application.job_url} target="_blank" rel="noreferrer">View job posting ↗</a>}
          </div>
          {application.notes && <p className="application-notes">{application.notes}</p>}
        </div>
      </div>
      <div className="application-actions">
        <Link className="text-button" to={'/applications/' + application.id + '/preparation'}>Interview prep</Link>
        <Link className="text-button" to={'/applications/' + application.id + '/interview'}>Mock interview</Link>
        <Link className="text-button" to={'/applications/' + application.id + '/match'}>Resume match</Link>
        <button className="text-button" type="button" onClick={() => onEdit(application)}>Edit</button>
        <button className="text-button delete-button" type="button" onClick={() => onDelete(application)}>Delete</button>
      </div>
    </article>
  )
})

export default function ApplicationsPage({ user, auth }) {
  const { applications, loading, error, notice, saving, save, remove, clearMessages } = useApplications(user.id)
  const [filter, setFilter] = useState('all')
  const [form, setForm] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  useEffect(() => { adminService.check().then(() => setIsAdmin(true)).catch(() => setIsAdmin(false)) }, [])
  const filtered = useMemo(
    () => filter === 'all' ? applications : applications.filter((item) => item.status === filter),
    [applications, filter],
  )
  const { activeCount, offerCount } = useMemo(() => ({
    activeCount: applications.filter((item) => ['applied', 'interviewing'].includes(item.status)).length,
    offerCount: applications.filter((item) => item.status === 'offer').length,
  }), [applications])

  const openForm = useCallback((application = null) => {
    clearMessages()
    setForm(application)
    setFormOpen(true)
  }, [clearMessages])
  const removeApplication = useCallback((application) => {
    if (window.confirm('Delete the ' + application.role + ' application at ' + application.company + '?')) remove(application.id)
  }, [remove])

  return (
    <main className="dashboard-shell">
      <header className="dashboard-topbar">
        <Brand />
        <div className="dashboard-account">
          {isAdmin && <Link className="text-button" to="/admin">Admin</Link>}
          <span className="dashboard-user-email">{user.email}</span>
          <button className="text-button" type="button" onClick={auth.signOut} disabled={auth.busy}>{auth.busy ? 'Signing out…' : 'Sign out'}</button>
        </div>
      </header>
      <section className="dashboard-content">
        <div className="dashboard-heading-row">
          <div>
            <p className="form-kicker">Your career workspace</p>
            <h1 className="dashboard-title">Applications</h1>
            <p className="dashboard-subtitle">Keep every opportunity moving, one thoughtful step at a time.</p>
          </div>
          <button className="primary-button" type="button" onClick={() => openForm()}><span aria-hidden="true">＋</span> Add application</button>
        </div>
        {auth.error && <p className="dashboard-error" role="alert">{auth.error}</p>}
        {notice && <p className="dashboard-notice" role="status">{notice}</p>}
        {error && !formOpen && <p className="dashboard-error" role="alert">{error}</p>}
        <div className="summary-grid" aria-label="Application summary">
          <article className="summary-card"><span className="summary-label">All applications</span><strong>{applications.length}</strong><span className="summary-hint">opportunities in your list</span></article>
          <article className="summary-card"><span className="summary-label">In progress</span><strong>{activeCount}</strong><span className="summary-hint">applied or interviewing</span></article>
          <article className="summary-card"><span className="summary-label">Offers</span><strong>{offerCount}</strong><span className="summary-hint">good news so far</span></article>
        </div>
        <div className="applications-toolbar">
          <div><h2>Your opportunities</h2><span>{applications.length === 1 ? '1 application' : applications.length + ' applications'}</span></div>
          <label className="filter-control">Show
            <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter applications by status">
              <option value="all">All statuses</option>
              {applicationStatuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
            </select>
          </label>
        </div>
        {loading ? (
          <div className="dashboard-empty"><span className="loading-mark">C</span><p>Loading your applications…</p></div>
        ) : filtered.length === 0 ? (
          <div className="dashboard-empty">
            <span className="empty-icon" aria-hidden="true">↗</span>
            <h3>{filter === 'all' ? 'Your next opportunity starts here.' : 'No applications with this status yet.'}</h3>
            <p>{filter === 'all' ? 'Add a role you’re considering or have already applied for.' : 'Choose another status or add an application to your list.'}</p>
            {filter === 'all' && !error && <button className="primary-button" type="button" onClick={() => openForm()}>Add your first application</button>}
          </div>
        ) : (
          <div className="application-list">
            {filtered.map((application) => <ApplicationCard key={application.id} application={application} onEdit={openForm} onDelete={removeApplication} />)}
          </div>
        )}
      </section>
      <footer className="dashboard-footer"><span>© {new Date().getFullYear()} Career OS</span><span>Your next move, at your pace.</span></footer>
      {formOpen && <ApplicationForm application={form} saving={saving} error={error} onClose={() => setFormOpen(false)} onSave={save} />}
    </main>
  )
}

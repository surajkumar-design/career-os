import { supabase } from '../../supabaseClient'
import { dateLabel } from '../../lib/dateLabel'
import { usePreferences } from '../settings/preferences'
import DataTable from '../../components/DataTable'
import { localPage } from './applicationPageData'
import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import ApplicationForm from './ApplicationForm'
import { applicationStatuses } from './applicationService'
import { useApplications } from './useApplications'
import './applications.css'

function StatusHistory({ id }) {
  const [history, setHistory] = useState([])
  const [error, setError] = useState(false)
  async function load(event) {
    if (!event.currentTarget.open) return
    const { data, error } = await supabase.from('application_history').select('id,previous_status,status,changed_at')
      .eq('application_id', id).order('changed_at', { ascending: false })
    setError(Boolean(error))
    setHistory(data ?? [])
  }
  return <details onToggle={load}><summary>History</summary>
    {error ? <small>Could not load history.</small> : history.length ? history.map(item =>
      <small key={item.id}>{item.previous_status || 'Added'} to {item.status} - {dateLabel(item.changed_at)}</small>
    ) : <small>No recorded changes.</small>}
  </details>
}

function ApplicationCells({ application, onEdit, onDelete }) {
  const status = applicationStatuses.find(item => item.value === application.status)
  return <>
    <td><strong>{application.role}</strong>
      {application.job_url && <small><a href={application.job_url} target="_blank" rel="noreferrer">View job posting</a></small>}
      {application.notes && <details><summary>Notes</summary><p className="application-notes">{application.notes}</p></details>}
    </td>
    <td>{application.company}<small>{application.location}</small></td>
    <td><span className={'status-pill status-' + application.status}>{status?.label ?? application.status}</span><StatusHistory id={application.id} /></td>
    <td>{application.applied_at ? new Date(application.applied_at + 'T00:00:00').toLocaleDateString() : '-'}</td>
    <td>
      <div className="application-actions">
        <Link className="text-button" to={'/applications/' + application.id + '/timeline'}>Timeline</Link>
        <Link className="text-button" to={'/schedule?job=' + application.id}>Interviews</Link>
        <Link className="text-button" to={'/preparation?job=' + application.id}>Interview prep</Link>
        <Link className="text-button" to={'/applications/' + application.id + '/interview'}>Mock interview</Link>
        <Link className="text-button" to={'/applications/' + application.id + '/match'}>Resume match</Link>
        <button className="text-button" type="button" onClick={() => onEdit(application)}>Edit</button>
        <button className="text-button delete-button" type="button" onClick={() => onDelete(application)}>Delete</button>
      </div>
    </td>
  </>
}

export default function ApplicationsPage({ user, auth }) {
  const { applications, loading, error, notice, saving, save, remove, clearMessages } = useApplications(user.id)
  const [form, setForm] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [page, setPage] = useState(1)
  const { settings } = usePreferences()
  const [query, setQuery] = useState({ per_page: settings.page_size })
  const table = useMemo(() => localPage(applications, query, page), [applications, query, page])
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
    if (window.confirm('Delete the ' + application.role + ' application at ' + application.company + ' and its scheduled interviews and status history?')) remove(application.id)
  }, [remove])

  return (
    <main className="dashboard-shell">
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
        </div>
        {loading ? (
          <div className="dashboard-empty"><span className="loading-mark">C</span><p>Loading your applications…</p></div>
        ) : applications.length === 0 ? (
          <div className="dashboard-empty">
            <span className="empty-icon" aria-hidden="true">↗</span>
            <h3>Your next opportunity starts here.</h3>
            <p>Add a role you are considering or have already applied for.</p>
            {!error && <button className="primary-button" type="button" onClick={() => openForm()}>Add your first application</button>}
          </div>
        ) : (
          <DataTable filters={[['status', 'Status', applicationStatuses.map(item => item.value)]]}
            label="Applications"  dateLabel="Applied" placeholder="Search company, role or notes" data={table}
            onChange={(next, options) => { setPage(next); setQuery(options) }}
            columns={[['Role', 'role'], ['Company', 'company'], ['Status', 'status'], ['Applied', 'applied_at'], ['Actions']]}>
            {application => <ApplicationCells application={application} onEdit={openForm} onDelete={removeApplication} />}
          </DataTable>
        )}
      </section>
      <footer className="dashboard-footer"><span>© {new Date().getFullYear()} Career OS</span><span>Your next move, at your pace.</span></footer>
      {formOpen && <ApplicationForm application={form} saving={saving} error={error} onClose={() => setFormOpen(false)} onSave={save} />}
    </main>
  )
}

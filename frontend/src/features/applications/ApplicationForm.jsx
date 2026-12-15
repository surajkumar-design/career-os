import { useState } from 'react'
import { applicationStatuses, emptyApplication } from './applicationService'

export default function ApplicationForm({ application, saving, error, onClose, onSave }) {
  const [form, setForm] = useState(() => ({
    ...emptyApplication(),
    ...(application ?? {}),
    job_url: application?.job_url ?? '',
    location: application?.location ?? '',
    applied_at: application?.applied_at ?? '',
    notes: application?.notes ?? '',
  }))

  const change = (event) => {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
  }

  const submit = async (event) => {
    event.preventDefault()
    if (await onSave(form, application?.id)) onClose()
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose() }}>
      <section className="application-modal" role="dialog" aria-modal="true" aria-labelledby="application-modal-title" onKeyDown={(event) => { if (event.key === 'Escape' && !saving) onClose() }}>
        <div className="modal-heading">
          <div><p className="form-kicker">Keep the details together</p><h2 id="application-modal-title">{application ? 'Edit application' : 'Add an application'}</h2></div>
          <button className="modal-close" type="button" onClick={onClose} disabled={saving} aria-label="Close form">×</button>
        </div>
        <form className="application-form" onSubmit={submit}>
          <div className="form-field-grid">
            <label>Company <input autoFocus name="company" value={form.company} onChange={change} placeholder="e.g. Northstar Labs" required /></label>
            <label>Role <input name="role" value={form.role} onChange={change} placeholder="e.g. Product Designer" required /></label>
            <label>Status <select name="status" value={form.status} onChange={change}>{applicationStatuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}</select></label>
            <label>Location <input name="location" value={form.location} onChange={change} placeholder="City, remote, or hybrid" /></label>
            <label>Job posting URL <input name="job_url" type="url" value={form.job_url} onChange={change} placeholder="https://…" /></label>
            <label>Date applied <input name="applied_at" type="date" value={form.applied_at} onChange={change} /></label>
          </div>
          <label className="notes-field">Notes <textarea name="notes" rows="4" value={form.notes} onChange={change} placeholder="People to follow up with, interview prep, or anything to remember…" /></label>
          {error && <p className="error-message" role="alert">{error}</p>}
          <div className="modal-actions">
            <button className="secondary-button" type="button" onClick={onClose} disabled={saving}>Cancel</button>
            <button className="primary-button" type="submit" disabled={saving}>{saving ? 'Saving…' : application ? 'Save changes' : 'Add application'}</button>
          </div>
        </form>
      </section>
    </div>
  )
}

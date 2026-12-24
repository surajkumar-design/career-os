import { useState } from 'react'
import { localInput, suggestedJob, joinUrl } from './calendar'

export default function InterviewForm({ row, jobs, schedule, cancel, add }) {
  const suggested = row.application_id || suggestedJob(row, jobs)?.id || ''
  const [error, setError] = useState('')
  const [mark, setMark] = useState(true)
  const [job, setJob] = useState(suggested)
  const selected = jobs.find(item => item.id === job)
  const canAdvance = !row.id && ['saved', 'applied'].includes(selected?.status)
  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    const start = new Date(values.starts_at)
    const end = new Date(values.ends_at)
    if (!(end > start)) return setError('Choose an end after the start time.')
    if (values.meeting_url && !joinUrl(values.meeting_url)) return setError('Use an HTTPS meeting link without embedded credentials.')
    if (!values.round.trim()) return setError('Enter an interview round.')
    for (const name of ['reminder_day', 'reminder_half_hour', 'email_alerts']) values[name] = form.elements[name].checked
    const record = { ...values, application_id: job, round: values.round.trim(),
      starts_at: start.toISOString(), ends_at: end.toISOString(), meeting_url: values.meeting_url || null,
      mark_interviewing: canAdvance && mark,
    }
    if (!row.id && row.google_event) {
      record.google_event = row.google_event
      record.google_revision = row.google_revision
    }
    if (await schedule.save(record, row.id)) cancel()
  }
  return <form className="ws-card schedule-form" onSubmit={submit}>
    <header><h2>{row.id ? 'Edit interview' : row.google_event ? 'Review Google invitation' : 'Schedule interview'}</h2>
      <button type="button" className="ws-link" onClick={cancel}>Close</button></header>
    <p>Times use {Intl.DateTimeFormat().resolvedOptions().timeZone}. Changes here only affect Career OS.</p>
    <div className="schedule-fields">
      <label>Application<select required value={job} onChange={e => setJob(e.target.value)} disabled={Boolean(row.id)}>
        <option value="">Choose a role</option>{jobs.map(item => <option key={item.id} value={item.id}>{item.company} - {item.role}</option>)}
      </select></label>
      <label>Interview round<input required name="round" maxLength={180} placeholder="Technical round 1" defaultValue={row.round} /></label>
      <label>Starts<input required name="starts_at" type="datetime-local" defaultValue={localInput(row.starts_at)} /></label>
      <label>Ends<input required name="ends_at" type="datetime-local" defaultValue={localInput(row.ends_at)} /></label>
      <label>Mode<select name="mode" defaultValue={row.mode || 'Online'}>{['Online','Phone','In person'].map(mode => <option key={mode}>{mode}</option>)}</select></label>
      <label>Meeting link<input type="url" name="meeting_url" maxLength={2048} defaultValue={row.meeting_url || ''} /></label>
      <label>Interviewer<input name="interviewer" maxLength={200} defaultValue={row.interviewer || ''} /></label>
      <label>Location<input name="location" maxLength={500} defaultValue={row.location || ''} /></label>
      {row.id && <>
        <label>Status<select name="status" defaultValue={row.status}>
          <option value="scheduled">Scheduled</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option>
        </select></label>
        <label>Result<select name="result" defaultValue={row.result || 'Pending'}>
          {['Pending', 'Passed', 'Not selected'].map(result => <option key={result}>{result}</option>)}
        </select></label>
      </>}
    </div>
    {!row.id && <button type="button" className="ws-link" onClick={add}>Add a missing application</button>}
    <label>Preparation notes<textarea name="notes" maxLength={6000} defaultValue={row.notes || ''} /></label>
    {row.id && <label>Feedback<textarea name="feedback" maxLength={6000} defaultValue={row.feedback || ''} /></label>}
    {canAdvance && <label><input type="checkbox" checked={mark} onChange={e => setMark(e.target.checked)} /> Move application to Interviewing</label>}
    <div className="schedule-actions">
      <label><input type="checkbox" name="reminder_day" defaultChecked={row.reminder_day ?? true} /> 1 day before</label>
      <label><input type="checkbox" name="reminder_half_hour" defaultChecked={row.reminder_half_hour ?? true} /> 30 minutes before</label>
      <label><input type="checkbox" name="email_alerts" defaultChecked={row.email_alerts || false} /> Also email me</label>
    </div>
    {(error || schedule.error) && <p role="alert">{error || schedule.error}</p>}
    <div className="schedule-actions"><button className="ws-primary" disabled={schedule.busy || !jobs.length}>
      {row.id ? 'Save changes' : row.google_event ? 'Confirm and add' : 'Save interview'}</button>
      <button type="button" className="ws-link" onClick={cancel}>Cancel</button></div>
  </form>
}

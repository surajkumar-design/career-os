import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { dateLabel } from '../../lib/dateLabel'
import { joinUrl, suggestedJob } from './calendar'
import InterviewForm from './InterviewForm'
import './schedule.css'

function When({ row }) {
  const minutes = Math.round((Date.parse(row.ends_at) - Date.parse(row.starts_at)) / 60000)
  return <p>{dateLabel(row.starts_at)} - {minutes} min</p>
}

export function Upcoming({ events, jobs, title = 'Upcoming interviews', suggestions = 0 }) {
  return <section className="ws-card">
    <header><h2>{title}</h2><Link to="/schedule">View schedule</Link></header>
    {suggestions > 0 && <p><Link to="/schedule">{suggestions} invitations to review</Link></p>}
    {!events.length && <p>No scheduled interviews. <Link to="/settings?tab=connected">Connect Google Calendar</Link></p>}
    {events.map(row => <Link key={row.id} className="ws-row" to={'/schedule?job=' + row.application_id}>
      <span>{jobs.find(job => job.id === row.application_id)?.company} - {row.round}<small>{dateLabel(row.starts_at)}</small></span>
    </Link>)}
  </section>
}

export default function Schedule({ schedule, jobs, add }) {
  const [params, setParams] = useSearchParams()
  const jobId = params.get('job')
  const [editing, setEditing] = useState(null)
  const [history, setHistory] = useState(false)
  const [search, setSearch] = useState('')
  const { link, events, suggestions, refresh, busy, loading, error, notice, now } = schedule
  const roles = new Map(jobs.map(job => [job.id, job]))
  const open = item => { setEditing(item); window.scrollTo(0, 0) }
  const items = events.filter(row => {
    const job = roles.get(row.application_id)
    const past = row.status !== 'scheduled' || Date.parse(row.ends_at) <= now
    return past === history && (!jobId || jobId === row.application_id) &&
      [row.round, job?.company, job?.role].join(' ').toLowerCase().includes(search.trim().toLowerCase())
  })
  if (history) items.reverse()
  if (editing) return <InterviewForm row={editing} jobs={jobs} schedule={schedule} cancel={() => setEditing(null)} add={add} />
  return <>
    <section className="ws-card">
      <header><h2>{link?.configured && link.connected && !link.reconnect ? 'Google Calendar connected' : 'Plan your next interview'}</h2>
        <div className="schedule-actions">
          <button className="ws-link" disabled={busy} onClick={refresh}>{busy ? 'Refreshing...' : 'Refresh'}</button>
          <button className="ws-primary" onClick={() => open({ application_id: jobId })}>Add interview</button>
        </div>
      </header>
      {link && !link.configured && <p role="status">Calendar setup is pending on the server. You can still schedule interviews manually.</p>}
      {link?.configured && <p>{link.connected ? 'Read only. Review suggested interviews before adding them.' : 'Connect a calendar to detect invitations, or add a confirmed interview manually.'}
        {' '}<Link to="/settings?tab=connected">{link.connected ? 'Manage connection' : 'Connect Google Calendar'}</Link></p>}
      {link?.synced_at && <p>Last synced {dateLabel(link.synced_at)}</p>}
      {link?.configured && link.reconnect && <p role="alert">Reconnect Google Calendar to resume updates.</p>}
      {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    </section>
    {[false, true].map(other => {
      const rows = suggestions.filter(row => Boolean(row.other_meeting) === other)
      if (!rows.length) return null
      return <section key={String(other)} className="ws-card">
      <details open={!other}>
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{other ? 'Other video meetings' : 'Invitations to review'} ({rows.length})</summary>
      {other && <p>These meetings have a video link but no interview keywords. Review one to add it as an interview.</p>}
      {rows.map(row => {
        const job = suggestedJob(row, jobs)
        return <article className="schedule-entry" key={row.google_event}>
          <strong>{row.round}</strong><When row={row} />
          <p>{job ? 'Suggested match: ' + job.company + ' - ' + job.role : 'Choose an application during review.'}</p>
          <div className="schedule-actions"><button className="ws-primary" onClick={() => open(row)}>Review and edit</button>
            <button className="ws-link" disabled={busy} onClick={() => schedule.ignore(row)}>Ignore</button></div>
        </article>
      })}
      </details>
    </section>
    })}
    <section className="ws-card">
      <header><div className="ws-switch">{['Upcoming','History'].map((name,i) =>
        <button key={name} aria-pressed={history === Boolean(i)} onClick={() => setHistory(Boolean(i))}>{name}</button>)}</div>
        <input type="search" aria-label="Search interviews" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search role or company" />
      </header>
      {jobId && <p>{roles.get(jobId)?.company} <button className="ws-link" onClick={() => setParams({})}>Show all applications</button></p>}
      {loading ? <p role="status">Loading interviews...</p> : !items.length && <p>{history ? 'No past interviews found.' : 'No upcoming interviews found.'}</p>}
      {items.map(row => {
        const job = roles.get(row.application_id)
        const url = joinUrl(row.meeting_url)
        const path = '/applications/' + row.application_id
        return <article className="schedule-entry" key={row.id}>
          <header><h2>{job?.company} - {job?.role}</h2>
            <button className="ws-link" onClick={() => open(row)}>{history ? 'Edit interview' : 'Edit or reschedule'}</button>
          </header>
          <p><strong>{row.round}</strong> / {row.mode} / {row.status}{row.google_event ? ' / Google Calendar' : ''}</p>
          <When row={row} />
          {row.interviewer && <p>Interviewer: {row.interviewer}</p>}
          {row.location && <p>{row.location}</p>}
          {row.notes && <details><summary>Preparation notes</summary><p>{row.notes}</p></details>}
          {row.feedback && <p>Feedback: {row.feedback}</p>}
          {row.result && <p>Result: {row.result}</p>}
          <Link to={path + '/feedback#round-' + row.id}>Interview feedback</Link>
          {!history && <div className="schedule-actions">
            {url && <a href={url.href} target="_blank" rel="noopener noreferrer">Join meeting ({url.hostname})</a>}
            <Link to={'/preparation?job=' + row.application_id}>Interview prep</Link>
            <Link to={path + '/interview'} state={{ round: row.round }}>Practice with AI</Link>
            <button className="ws-link" disabled={busy} onClick={() => {
              if (window.confirm('Cancel this interview in Career OS only? The Google event will be unchanged.')) schedule.save({ status: 'cancelled' }, row.id)
            }}>Cancel interview</button>
          </div>}
        </article>
      })}
    </section>
  </>
}

import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../supabaseClient'
import { dateLabel } from '../../lib/dateLabel'
import { useCloudList } from './useCloudList'
import { prepSelection } from './prepSelection'

function RolePrep({ job, rounds, recaps, edit }) {
  const [details, setDetails] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    supabase.from('job_applications').select('job_description, preparation_notes')
      .eq('id', job.id).single().then(({ data, error }) => {
        if (!active) return
        if (error || !data) setFailed(true)
        else setDetails(data)
      })
    return () => { active = false }
  }, [job.id])
  const path = '/applications/' + job.id
  const description = details?.job_description || ''
  const practice = round => ({ round, description: description.slice(0, 8000) })
  const matches = recaps.items.filter(item => item.company === job.company && item.role === job.role)
  return <div className="ws-panels">
    <div className="ws-stack">
      <section className="ws-card">
        <header><div><p className="ws-eyebrow">{job.company}</p><h2>{job.role}</h2></div>
          <button className="ws-link" onClick={() => edit(job)}>Edit application</button></header>
        <p>{[job.location, job.status, job.applied_at && 'Applied ' + job.applied_at].filter(Boolean).join(' · ')}</p>
        {job.job_url && /^https?:\/\//i.test(job.job_url) && <p><a href={job.job_url} target="_blank" rel="noreferrer">View job posting ↗</a></p>}
        {job.notes && <details><summary>Application notes</summary><p className="prep-copy">{job.notes}</p></details>}
      </section>
      {failed && <p role="alert">Unable to load the saved description and notes. Reload to try again.</p>}
      {!failed && !details && <p role="status">Loading preparation materials…</p>}
      <section className="ws-card">
        <header><h2>Preparation notes</h2><Link to={path + '/preparation'}>Edit notes &amp; STAR guide</Link></header>
        {details && <p className="prep-copy">{details.preparation_notes || 'Write down examples, likely questions and what you want to ask the interviewer.'}</p>}
      </section>
      <section className="ws-card">
        <header><h2>Job description</h2><Link to={path + '/match'}>Resume analyzer</Link></header>
        {details && <p className="prep-copy">{description || 'Save a match in Resume analyzer to bring the job description here.'}</p>}
      </section>
    </div>
    <div className="ws-stack">
      <section className="ws-card">
        <header><h2>Upcoming rounds</h2><Link to={'/schedule?job=' + job.id}>View schedule</Link></header>
        {!rounds.length && <p>No upcoming rounds for this application.</p>}
        {rounds.map((row, index) => <article className="schedule-entry" key={row.id}>
          {index === 0 && <p className="ws-eyebrow">Next interview</p>}
          <strong>{row.round}</strong>
          <p>{dateLabel(row.starts_at)} · {row.mode}</p>
          {row.interviewer && <p>With {row.interviewer}</p>}
          {row.location && <p>{row.location}</p>}
          {row.notes && <p className="prep-copy">{row.notes}</p>}
          <Link to={path + '/interview'} state={practice(row.round)}>Practice this round →</Link>
        </article>)}
      </section>
      <section className="ws-card">
        <header><h2>Mock interviews</h2><Link to={path + '/interview'} state={practice()}>Start practice →</Link></header>
        {description && <p>Practice uses your saved job description, up to 8,000 characters. You can edit it before starting.</p>}
        {recaps.error ? <p role="alert">{recaps.error}</p> : recaps.busy ? <p>Loading recaps…</p> :
          <p>{matches.length ? 'Saved recaps matching this company and role' : 'No saved recaps for this company and role yet.'}</p>}
        {matches.map(item => <details key={item.id}><summary>{dateLabel(item.time)}</summary>
          <p className="prep-copy">{item.summary}</p></details>)}
      </section>
    </div>
  </div>
}

export default function PrepDashboard({ jobs, schedule, userId, add, edit }) {
  const [params, setParams] = useSearchParams()
  const recaps = useCloudList('interview_recaps', 'career-recaps-' + userId, 'time')
  if (!jobs.length) return <section className="ws-card"><header><h2>Add an application to start preparing</h2>
    <button className="ws-primary" onClick={add}>Add application</button></header></section>
  if (schedule.loading) return <p role="status">Loading interviews…</p>
  const { job, rounds } = prepSelection(jobs, schedule.events, schedule.now, params.get('job'))
  return <>
    <label className="prep-picker">Application
      <select value={job?.id || ''} onChange={event => setParams({ job: event.target.value })}>
        {!job && <option value="" disabled>Choose an application</option>}
        {jobs.map(item => <option value={item.id} key={item.id}>{item.company} — {item.role} · {item.status}</option>)}
      </select>
    </label>
    {schedule.error && <p role="alert">{schedule.error}</p>}
    {job ? <RolePrep key={job.id} job={job} rounds={rounds} recaps={recaps} edit={edit} /> :
      <p role="alert">This application is unavailable. Choose another application.</p>}
  </>
}

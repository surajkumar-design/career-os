import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Brand from '../../components/Brand'
import { supabase } from '../../supabaseClient'
import { dateLabel } from '../../lib/dateLabel'
import { applicationStatuses } from './applicationService'
import './activity.css'

const statusLabel = value => applicationStatuses.find(status => status.value === value)?.label || value
const results = ['Pending', 'Passed', 'Not selected']

function Feedback({ round, save, busy, expanded }) {
  return <details className="activity-entry" id={'round-' + round.id} open={expanded || undefined}>
    <summary>{round.round} · {dateLabel(round.starts_at, true)} · {round.status} · {round.result || 'Pending'}</summary>
    <form onSubmit={event => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      save(round.id, { result: fields.get('result'), feedback: fields.get('feedback').trim() || null })
    }}>
      <label>Result<select name="result" defaultValue={round.result || 'Pending'}>
        {results.map(result => <option key={result}>{result}</option>)}
      </select></label>
      <label>Feedback<textarea name="feedback" maxLength={6000} defaultValue={round.feedback || ''}
        placeholder="Questions asked, what went well, what to improve, and next steps" /></label>
      <button className="primary-button" disabled={busy}>Save feedback</button>
    </form>
  </details>
}

export default function ApplicationActivity({ application, feedback }) {
  const id = application.id
  const { hash } = useLocation()
  const navigate = useNavigate()
  const path = '/applications/' + id
  const activeTab = feedback ? 'feedback' : 'timeline'
  const tabs = [['timeline', 'Timeline'], ['feedback', 'Interview feedback']]

  function moveTab(event) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home' ? 'timeline' : event.key === 'End' ? 'feedback' :
      activeTab === 'timeline' ? 'feedback' : 'timeline'
    navigate(path + '/' + next)
    document.getElementById('activity-tab-' + next)?.focus()
  }
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    Promise.all([
      supabase.from('application_history').select('id,previous_status,status,changed_at').eq('application_id', id).order('changed_at', { ascending: false }),
      supabase.from('scheduled_interviews').select('id,round,status,result,feedback,starts_at').eq('application_id', id).order('starts_at', { ascending: false }),
      supabase.from('application_activities').select('id,title,notes,occurred_at').eq('application_id', id).order('occurred_at', { ascending: false }),
    ]).then(([history, rounds, activities]) => {
      if (!active) return
      if (rounds.error || (!feedback && (history.error || activities.error))) {
        setError('Could not load application activity. Refresh to try again.')
        return
      }
      setData({ history: history.data ?? [], rounds: rounds.data ?? [], activities: activities.data ?? [] })
    })
    return () => { active = false }
  }, [id, feedback])

  async function mutate(query, update, message) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { data: saved, error: problem } = await query.single()
      if (problem || !saved) throw new Error()
      setData(previous => update(previous, saved))
      setNotice(message)
      return true
    } catch {
      setError('Could not save the change. Please try again.')
      return false
    } finally {
      setBusy(false)
    }
  }

  async function add(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const title = fields.get('title').trim()
    const date = new Date(fields.get('date'))
    if (!title || !Number.isFinite(date.getTime())) return
    const query = supabase.from('application_activities').insert({
      application_id: id, title, notes: fields.get('notes').trim() || null, occurred_at: date.toISOString(),
    }).select('id,title,notes,occurred_at')
    if (await mutate(query, (old, saved) => ({ ...old, activities: [...old.activities, saved] }), 'Activity added.')) form.reset()
  }

  const entries = data ? [
    { key: 'created', date: application.created_at, title: 'Application created' },
    ...(application.applied_at ? [{ key: 'applied', date: application.applied_at, title: 'Applied', dateOnly: true }] : []),
    ...data.history.filter(item => item.previous_status).map(item => ({
      key: 'status-' + item.id, date: item.changed_at, title: statusLabel(item.previous_status) + ' → ' + statusLabel(item.status),
    })),
    ...data.rounds.map(row => ({
      key: 'round-' + row.id, date: row.starts_at, title: row.round, note: [row.status, row.result].filter(Boolean).join(' · '),
    })),
    ...data.activities.map(item => ({ key: 'activity-' + item.id, date: item.occurred_at, title: item.title, note: item.notes, custom: item.id })),
  ].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)) : []

  return <main className="dashboard-shell activity-page">
    <header className="dashboard-topbar"><Brand /><Link to="/applications">Back to applications</Link></header>
    <div className="activity-content">
      <p className="form-kicker">{application.company}</p>
      <h1 className="dashboard-title">{application.role}</h1>
      <div className="activity-navigation">
        <div className="activity-tabs" role="tablist" aria-label="Application activity">
          {tabs.map(([tab, label]) => <button key={tab} type="button" role="tab" id={'activity-tab-' + tab}
            aria-selected={activeTab === tab} aria-controls={'activity-pane-' + tab}
            tabIndex={activeTab === tab ? 0 : -1} onKeyDown={moveTab}
            onClick={() => navigate(path + '/' + tab)}>{label}</button>)}
        </div>
        <Link to={'/schedule?job=' + id}>Scheduled interviews</Link>
      </div>
      {tabs.map(([tab]) => <div key={tab} role="tabpanel" id={'activity-pane-' + tab}
        aria-labelledby={'activity-tab-' + tab} hidden={activeTab !== tab}>
      {activeTab === tab && <>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!data && !error && <p role="status">Loading application activity…</p>}
      {data && (feedback ? <section>
        <h2>Interview feedback</h2>
        {data.rounds.length ? data.rounds.map(round => <Feedback key={round.id} round={round} busy={busy} expanded={hash === '#round-' + round.id}
          save={(roundId, value) => mutate(supabase.from('scheduled_interviews').update(value).eq('id', roundId)
            .eq('application_id', id).select('id,round,status,result,feedback,starts_at'),
          (old, saved) => ({ ...old, rounds: old.rounds.map(row => row.id === saved.id ? saved : row) }), 'Feedback saved.')} />)
          : <p>No rounds yet. <Link to={'/schedule?job=' + id}>Schedule an interview</Link> to track its feedback.</p>}
      </section> : <>
        <section><h2>Add an activity</h2>
          <form onSubmit={add}>
            <label>Activity<input name="title" required maxLength={160} placeholder="Recruiter called" /></label>
            <label>Date and time<input type="datetime-local" name="date" required /></label>
            <label>Notes (optional)<textarea name="notes" maxLength={3000} /></label>
            <button className="primary-button" disabled={busy}>Add activity</button>
          </form>
        </section>
        <section><h2>Application timeline</h2>
          <ol>{entries.map(entry => <li key={entry.key} className="activity-entry">
            <div><strong>{entry.title}</strong><small>{entry.dateOnly ? new Date(entry.date + 'T00:00:00').toLocaleDateString() : dateLabel(entry.date, true)}</small></div>
            {entry.note && <p>{entry.note}</p>}
            {entry.custom && <button className="text-button" disabled={busy} onClick={() => {
              if (!window.confirm('Remove this timeline activity?')) return
              mutate(supabase.from('application_activities').delete().eq('id', entry.custom).eq('application_id', id).select('id'),
                (old, removed) => ({ ...old, activities: old.activities.filter(item => item.id !== removed.id) }), 'Activity removed.')
            }}>Remove activity</button>}
          </li>)}</ol>
        </section>
      </>)}
      </>}
      </div>)}
    </div>
  </main>
}

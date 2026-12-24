import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { dateLabel } from '../../lib/dateLabel'
import { useCloudList } from './useCloudList'
import Icon from './Icon'

export function ReminderList({ items, list, today }) {
  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const title = form.elements.titleText.value.trim()
    if (!title) return
    if (await list.create({ title, date: form.elements.due.value })) form.reset()
  }
  return <section className="ws-card">
    <h2>Application follow-ups</h2>
    <p>Follow-ups sync across devices.</p>
    {list.localCount > 0 && <button className="ws-link" disabled={list.busy} onClick={list.importLocal}>Import {list.localCount} local reminders to your account</button>}
    <form className="ws-form" onSubmit={submit}>
      <label>Reminder<input name="titleText" required pattern=".*\S.*" maxLength={160} placeholder="Follow up with the recruiter" /></label>
      <label>Due date<input name="due" type="date" defaultValue={today} required /></label>
      <button disabled={list.busy} className="ws-primary">Add reminder</button>
    </form>
    {!items.length && <p>No reminders scheduled.</p>}
    {items.map(item => <div className="ws-row" key={item.id}>
      <input type="checkbox" checked={item.done} aria-label={'Complete ' + item.title}
        disabled={list.busy} onChange={() => list.toggle(item)} />
      <span>{item.done ? <s>{item.title}</s> : item.title}
        <small>{!item.done && item.date < today && 'Overdue - '}{new Date(item.date + 'T00:00:00').toLocaleDateString()}</small></span>
      <button className="ws-link" disabled={list.busy} onClick={() => list.remove(item.id)}>Remove</button>
    </div>)}
  </section>
}

function Recaps({ userId }) {
  const { items, busy, error, remove, localCount, importLocal } = useCloudList('interview_recaps', 'career-recaps-' + userId, 'time')
  return <section className="ws-card">
    <h2>Interview history</h2>
    {error && <p role="alert">{error}</p>}
    {localCount > 0 && <button disabled={busy} className="ws-link" onClick={importLocal}>Import {localCount} local recaps to your account</button>}
    {!items.length && <p>After practice, choose Save recap to sync your feedback across devices.</p>}
    {items.map(item => <details key={item.id}>
      <summary>{item.role} at {item.company} - {dateLabel(item.time)}</summary>
      <p>{item.summary}</p><button className="ws-link" onClick={() => remove(item.id)}>Remove recap</button>
    </details>)}
  </section>
}

export function RoleTools({ section, rows, add, userId }) {
  const [search, setSearch] = useState('')
  const [saved, setSaved] = useState(null)
  const [error, setError] = useState('')
  const library = section === 'resumes'
  const practice = section === 'interviews'
  useEffect(() => {
    if (!library) return
    let active = true
    async function load() {
      const { supabase } = await import('../../supabaseClient')
      const matches = {}
      let offset = 0
      while (active) {
        const result = await supabase.from('job_applications').select('id,match_analyzed_at', { count: 'exact' })
          .not('match_analyzed_at', 'is', null).order('id').range(offset, offset + 499)
        if (result.error) throw result.error
        for (const row of result.data) matches[row.id] = row.match_analyzed_at
        offset += result.data.length
        if (!result.data.length || offset >= result.count) break
      }
      if (active) setSaved(matches)
    }
    load().catch(() => { if (active) setError('Could not load saved resumes. Try again from Applications.') })
    return () => { active = false }
  }, [library])
  const filtered = rows.filter(row => (!library || saved?.[row.id]) &&
    (row.company + ' ' + row.role).toLowerCase().includes(search.trim().toLowerCase()))
  return <div className="ws-stack">
    <section className="ws-card">
      <header><h2>{library ? 'Saved resume matches' : 'Choose an application'}</h2>
        <button className="ws-link" onClick={add}>Add application</button></header>
      <p>{library ? 'Open a saved match to review or replace the resume text for that role.' :
        practice ? 'Practice five questions with feedback for your chosen role.' : 'Compare your resume with a job description and check readability.'}</p>
      <input aria-label="Search roles" type="search" value={search} placeholder="Search company or role" onChange={e => setSearch(e.target.value)} />
      {error ? <p role="alert">{error}</p> : library && !saved ? <p>Loading saved matches...</p> :
        !filtered.length && <p>{search ? 'No matching roles.' : library ? 'No saved matches yet.' : 'Add an application to get started.'}</p>}
      {filtered.map(row => <Link className="ws-row" key={row.id} to={'/applications/' + row.id + (practice ? '/interview' : '/match')}>
        <span className="ws-initial">{row.company[0]}</span>
        <span>{row.role}<small>{row.company}{library && ' - ' + dateLabel(saved[row.id])}</small></span>
        <Icon name="arrow" />
      </Link>)}
      {library && <p><Link to="/analyzer">Analyze another resume</Link></p>}
    </section>
    {practice && <Recaps userId={userId} />}
  </div>
}

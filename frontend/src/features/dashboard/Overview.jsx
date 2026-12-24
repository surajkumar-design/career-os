import { Upcoming } from '../schedule/Schedule'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { applicationStatuses } from '../applications/applicationService'
import { summarize, trend } from './metrics'
import Icon from './Icon'

const colors = ['#a0b5b4', '#3d9270', '#6486d2', '#e9af48', '#d5786a', '#9985bd']

function Activity({ rows }) {
  const [monthly, setMonthly] = useState(false)
  const buckets = trend(rows, monthly)
  const peak = Math.max(1, ...buckets.map(item => item.count))
  return <section className="ws-card">
    <header><h2>Application activity</h2>
      <div className="ws-switch">{['Week', 'Month'].map((name, i) =>
        <button key={name} aria-pressed={monthly === Boolean(i)} onClick={() => setMonthly(Boolean(i))}>{name}</button>)}</div>
    </header>
    <p>{monthly ? 'Past six months' : 'Past seven days'} by date applied, or date added if missing</p>
    <div className="ws-bars">{buckets.map(({ date, count, label }) =>
      <div key={date.getTime()} title={date.toLocaleDateString() + ' - ' + count}>
        <strong>{count}</strong><i style={{ height: (count / peak * 75) + '%' }} /><span>{label}</span>
      </div>)}</div>
  </section>
}

function Distribution({ counts, total, share }) {
  const stops = applicationStatuses.reduce((stops, status, i) => {
    const start = stops.at(-1)?.end || 0
    const end = start + (counts[status.value] || 0) * 100 / (total || 1)
    return [...stops, { end, segment: colors[i] + ' ' + start + '% ' + end + '%' }]
  }, [])
  return <section className="ws-card">
    <h2>Application status</h2>
    <div className="ws-distribution">
      <div className="ws-ring" aria-hidden="true" style={{ background: total ? 'conic-gradient(' + stops.map(s => s.segment).join(',') + ')' : 'var(--ws-line)' }}>
        <div><strong>{total}</strong>Total</div>
      </div>
      <div>{applicationStatuses.map(({ value, label }, i) =>
        <div className="ws-key" key={value}><i style={{ background: colors[i] }} />{label}<b>{counts[value] || 0}</b></div>)}</div>
    </div>
    <p>{share == null ? 'Add a submitted application to see your interview share.' :
      share + '% of submitted applications are interviewing or have an offer.'}</p>
  </section>
}

export default function Overview({ schedule, rows, name, add, reminders, edit, today }) {
  const { counts, share } = summarize(rows)
  const stats = [
    ['Applications', rows.length, 'applications'], ['Interviewing', counts.interviewing, 'interviews'],
    ['Offers', counts.offer, 'offer'], ['Rejected', counts.rejected, 'rejected'],
  ]
  const pending = reminders.filter(item => !item.done)
  return <>
    <div className="ws-heading">
      <div><p className="ws-eyebrow">Dashboard</p><h1>Welcome back, {name}</h1></div>
      <button className="ws-primary" onClick={add}><Icon name="plus" />Add application</button>
    </div>
    <div className="ws-stats">{stats.map(([title, count, icon], i) =>
      <article className="ws-card" key={title}>
        <span className={'ws-stat-icon tone-' + i}><Icon name={icon} /></span>
        <div>{title}<strong>{count || 0}</strong></div>
      </article>)}</div>
    <div className="ws-panels">
      <Activity rows={rows} />
      <Distribution counts={counts} total={rows.length} share={share} />
      <section className="ws-card">
        <header><h2>Recent applications</h2><Link to="/applications">View all</Link></header>
        {rows.slice(0, 5).map(row => <button className="ws-row" key={row.id} onClick={() => edit(row)}>
          <span className="ws-initial">{row.company[0]?.toUpperCase()}</span>
          <span><strong>{row.role}</strong><small>{row.company}</small></span>
          <span className={'status-pill status-' + row.status}>{applicationStatuses.find(s => s.value === row.status)?.label}</span>
        </button>)}
        {!rows.length && <p><button className="ws-link" onClick={add}>Add your first application</button> to start tracking opportunities.</p>}
      </section>
      <div className="ws-stack">
        <Upcoming events={schedule.events.filter(item => item.status === 'scheduled' && Date.parse(item.ends_at) > schedule.now).slice(0, 3)}
          jobs={rows} suggestions={schedule.suggestions.length} />
        <section className="ws-card">
          <header><h2>Follow-ups</h2><Link to="/reminders">Manage</Link></header>
          {pending.slice(0, 3).map(item => <Link className="ws-row" key={item.id} to="/reminders">
            <Icon name="reminders" /><span>{item.title}<small>{item.date < today ? 'Overdue' : item.date === today ? 'Today' : new Date(item.date + 'T00:00:00').toLocaleDateString()}</small></span>
          </Link>)}
          {!pending.length && <p>No follow-ups scheduled. <Link to="/reminders">Set a reminder</Link></p>}
        </section>
        <section className="ws-card"><h2>Quick actions</h2>
          {[['analyzer', 'Analyze a resume'], ['interviews', 'Practice an interview']].map(([to, text]) =>
            <Link className="ws-row" key={to} to={'/' + to}><Icon name={to} /><span>{text}</span><Icon name="arrow" /></Link>)}
        </section>
      </div>
    </div>
  </>
}

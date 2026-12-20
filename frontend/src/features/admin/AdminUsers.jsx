import { useCallback, useRef, useState } from 'react'
import { adminService } from './adminService'

const dateLabel = (value) => value ? new Date(value).toLocaleString() : '—'
const actionLabel = { warn: 'Send warning', locked: 'Lock account', banned: 'Ban account', active: 'Restore access' }

export default function AdminUsers({ users, search, setSearch, onSearch, onPage, refresh }) {
  const [selectedId, setSelectedId] = useState('')
  const selectedIdRef = useRef('')
  const [review, setReview] = useState(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [nextState, setNextState] = useState('')
  const [reason, setReason] = useState('')
  const [evidenceValue, setEvidenceValue] = useState('')
  const [evidenceNote, setEvidenceNote] = useState('')
  const [immediateBan, setImmediateBan] = useState(false)

  const loadReview = useCallback(async (id) => {
    setLoading(true)
    setError('')
    try {
      const result = await adminService.reviewUser(id)
      if (selectedIdRef.current === id) setReview(result)
      return result
    } catch (problem) {
      if (selectedIdRef.current === id) setError(problem.message || 'Could not load the account review.')
      return null
    } finally {
      if (selectedIdRef.current === id) setLoading(false)
    }
  }, [])

  const chooseUser = (id) => {
    selectedIdRef.current = id
    setSelectedId(id)
    setReview(null)
    setNotice('')
    setNextState('')
    setReason('')
    setEvidenceValue('')
    setEvidenceNote('')
    setImmediateBan(false)
    loadReview(id)
  }

  const submitAction = async (event) => {
    event.preventDefault()
    if (!review || !nextState) return
    const [evidence_type, evidence_id] = evidenceValue ? evidenceValue.split(':') : [null, null]
    setSaving(true)
    setError('')
    setNotice('')
    try {
      if (nextState === 'warn') {
        await adminService.warnUser(review.user.id, { reason: reason.trim(), evidence_note: evidenceNote.trim(), evidence_type, evidence_id })
      } else {
        await adminService.setRestriction(review.user.id, {
          state: nextState, reason: reason.trim(), evidence_note: evidenceNote.trim(), evidence_type, evidence_id, immediate_ban: immediateBan,
        })
      }
      const result = await loadReview(review.user.id)
      refresh()
      setNotice(nextState === 'warn' ? 'Warning recorded. The user will see it when signed in.' : (result ? `Account ${result.state === 'active' ? 'restored' : result.state}.` : 'Account action saved. Refresh to review it.'))
      setNextState('')
      setReason('')
      setEvidenceValue('')
      setEvidenceNote('')
      setImmediateBan(false)
    } catch (problem) {
      setError(problem.message || 'Could not change account access.')
    } finally {
      setSaving(false)
    }
  }

  const evidence = review ? [
    ...review.security_events.map((item) => ({ type: 'security_event', ...item,
      label: `Security: ${item.event_type} (${item.feature || 'account'}) · ${dateLabel(item.created_at)}` })),
    ...review.ai_usage.map((item) => ({ type: 'ai_usage', ...item,
      label: `AI usage: ${item.feature} · ${item.status} · ${dateLabel(item.created_at)}` })),
  ] : []
  const options = review?.state === 'active'
    ? [['warn', 'Warn account'], ['locked', 'Lock account'], ['banned', 'Ban account']]
    : review?.state === 'locked'
      ? [['active', 'Unlock account'], ['banned', 'Ban account']]
      : [['active', 'Unban account']]
  const canSubmit = reason.trim().length >= 10 && nextState &&
    (!['banned', 'warn'].includes(nextState) || (evidenceValue && evidenceNote.trim().length >= 10))

  return <>
    <div className="admin-policy"><strong>Account access rules</strong><p>Use a lock to protect an account while investigating possible compromise. Ban only for confirmed serious or repeated misuse of Career OS, such as deliberate unauthorized access or sustained attempts to bypass service limits. A failed sign-in, ordinary AI use, or one rejected file is not proof of misuse.</p></div>
    <form className="admin-search" onSubmit={(event) => { event.preventDefault(); onSearch() }}>
      <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search this page by email or user ID" />
      <button className="admin-button" type="submit">Search</button>
    </form>
    <div className="admin-table-wrap"><table><thead><tr><th>User</th><th>Joined</th><th>Last sign in</th><th>State</th><th>Action</th></tr></thead>
      <tbody>{(users?.users ?? []).map((user) => <tr key={user.id}>
        <td><strong>{user.email || 'No email'}</strong><small>{user.id}</small></td>
        <td>{dateLabel(user.created_at)}</td><td>{dateLabel(user.last_sign_in_at)}</td>
        <td><span className={'admin-pill ' + (user.state !== 'active' ? 'is-alert' : '')}>{user.state === 'active' && !user.email_confirmed_at ? 'Unconfirmed' : user.state}</span></td>
        <td><button className="admin-button admin-button-quiet" type="button" disabled={saving} onClick={() => chooseUser(user.id)}>Review</button></td>
      </tr>)}</tbody></table>{!users?.users?.length && <p className="admin-empty">No users found on this page.</p>}</div>
    <div className="admin-pager"><button className="admin-button admin-button-quiet" disabled={(users?.page ?? 1) <= 1} onClick={() => onPage((users?.page ?? 1) - 1)}>Previous</button><span>Page {users?.page ?? 1}</span><button className="admin-button admin-button-quiet" disabled={(users?.users?.length ?? 0) < (users?.per_page ?? 25)} onClick={() => onPage((users?.page ?? 1) + 1)}>Next</button></div>

    {selectedId && <section className="admin-review" aria-label="Account review">
      <div className="admin-review-heading"><h2>Account review</h2><button className="admin-button admin-button-quiet" type="button" onClick={() => loadReview(selectedId)} disabled={loading}>Refresh evidence</button></div>
      {loading && <p>Loading evidence…</p>}
      {error && <p className="admin-message is-error" role="alert">{error}</p>}
      {notice && <p className="admin-message" role="status">{notice}</p>}
      {review && <>
        <p><strong>{review.user.email || review.user.id}</strong> · Current state: <strong>{review.state}</strong></p>
        {review.restriction && <p className="admin-current-reason">Current reason: {review.restriction.reason}</p>}
        <div className="admin-evidence-grid">
          <div><h3>Security events</h3>{review.security_events.length ? review.security_events.map((row) => <p key={row.id}>{row.event_type} · {row.feature || 'account'} <small>{dateLabel(row.created_at)}</small>{row.details?.reason && <small>{row.details.reason}</small>}</p>) : <p>No recorded security events.</p>}</div>
          <div><h3>AI usage</h3>{review.ai_usage.length ? review.ai_usage.map((row) => <p key={row.id}>{row.feature} · {row.status} · {row.duration_ms} ms <small>{dateLabel(row.created_at)}</small></p>) : <p>No recorded AI usage.</p>}</div>
          <div><h3>Support requests</h3><small>Requests matched by email are unverified. Do not treat them as proof of ownership or misuse.</small>{review.support_requests.length ? review.support_requests.map((row) => <p key={row.id}>{row.subject} · {row.status} <small>{dateLabel(row.created_at)}</small><small>{row.message}</small></p>) : <p>No linked support requests.</p>}</div>
        </div>
        <form className="admin-action-form" onSubmit={submitAction}>
          <h3>Decide account access</h3>
          <label htmlFor="admin-next-state">Action</label>
          <select id="admin-next-state" required value={nextState} onChange={(event) => setNextState(event.target.value)}><option value="">Choose an action</option>{options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          <label htmlFor="admin-reason">Reason for this decision</label>
          <textarea id="admin-reason" required minLength="10" maxLength="1000" value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Describe the verified reason or why access is being restored." />
          <label htmlFor="admin-evidence">Linked evidence {['banned', 'warn'].includes(nextState) ? '(required)' : '(optional)'}</label>
          <select id="admin-evidence" value={evidenceValue} onChange={(event) => setEvidenceValue(event.target.value)}><option value="">No linked record</option>{evidence.map((item) => <option key={`${item.type}:${item.id}`} value={`${item.type}:${item.id}`}>{item.label}</option>)}</select>
          <label htmlFor="admin-evidence-note">Evidence explanation {['banned', 'warn'].includes(nextState) ? '(required)' : '(optional)'}</label>
          <textarea id="admin-evidence-note" maxLength="3000" value={evidenceNote} onChange={(event) => setEvidenceNote(event.target.value)} placeholder="Explain why the selected record supports this decision. A flag alone is not proof." />
          {nextState === 'banned' && <label><input type="checkbox" checked={immediateBan} onChange={(event) => setImmediateBan(event.target.checked)} /> Immediate ban for serious misuse without a prior warning</label>}
          <button className="admin-button" type="submit" disabled={saving || !canSubmit}>{saving ? 'Saving…' : (actionLabel[nextState] || 'Save decision')}</button>
        </form>
        <h3>Decision history</h3>
        {review.history.length ? <div className="admin-history">{review.history.map((row) => <div key={row.id}><strong>{row.action}</strong> · {dateLabel(row.created_at)}<p>{row.reason}</p>{row.evidence_note && <small>Evidence: {row.evidence_note} ({row.evidence_type} {row.evidence_id})</small>}</div>)}</div> : <p className="admin-empty">No account decisions recorded yet.</p>}
      </>}
    </section>}
  </>
}

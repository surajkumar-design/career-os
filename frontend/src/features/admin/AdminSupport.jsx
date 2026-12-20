import { useState } from 'react'
import { adminService } from './adminService'

const dateLabel = (value) => value ? new Date(value).toLocaleString() : '—'

export default function AdminSupport({ requests, run, saving }) {
  const [selectedId, setSelectedId] = useState('')
  const [notes, setNotes] = useState('')
  const selected = requests.find((item) => item.id === selectedId)

  const choose = (item) => {
    setSelectedId(item.id)
    setNotes(item.admin_notes || '')
  }

  return <>
    <div className="admin-table-wrap"><table><thead><tr><th>Request</th><th>Account email</th><th>Category</th><th>Priority</th><th>Status</th><th>Received</th></tr></thead>
      <tbody>{requests.map((item) => <tr key={item.id}>
        <td><button type="button" className="admin-table-link" onClick={() => choose(item)}>{item.subject}</button><small>{item.message.slice(0, 120)}</small></td>
        <td>{item.contact_email || '—'}</td><td>{item.category.replaceAll('_', ' ')}</td>
        <td><select aria-label={`Priority for ${item.subject}`} value={item.priority} disabled={saving} onChange={(event) => run(() => adminService.updateSupport(item.id, { priority: event.target.value }), 'Priority updated.')}><option>low</option><option>normal</option><option>high</option><option>urgent</option></select></td>
        <td><select aria-label={`Status for ${item.subject}`} value={item.status} disabled={saving} onChange={(event) => run(() => adminService.updateSupport(item.id, { status: event.target.value }), 'Request status updated.')}><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select></td>
        <td>{dateLabel(item.created_at)}</td>
      </tr>)}</tbody></table>{!requests.length && <p className="admin-empty">No support requests yet.</p>}</div>
    {selected && <section className="admin-review" aria-label="Support request details">
      <h2>{selected.subject}</h2><p>{selected.contact_email || 'No contact email'} · {dateLabel(selected.created_at)}</p>
      <div className="admin-support-message">{selected.message}</div>
      <label htmlFor="admin-support-notes">Internal notes</label>
      <textarea id="admin-support-notes" value={notes} maxLength="5000" onChange={(event) => setNotes(event.target.value)} />
      <button className="admin-button" type="button" disabled={saving} onClick={() => run(() => adminService.updateSupport(selected.id, { admin_notes: notes }), 'Support notes saved.')}>Save notes</button>
      <p className="admin-guidance">Verify account ownership before restoring access. A support request is not proof of misuse or ownership by itself.</p>
    </section>}
  </>
}

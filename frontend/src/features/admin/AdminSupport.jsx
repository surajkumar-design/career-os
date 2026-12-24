import { dateLabel } from '../../lib/dateLabel'
import DataTable from '../../components/DataTable'
import { useEffect, useState } from 'react'
import { adminService } from './adminService'
import TicketConversation from '../support/TicketConversation'
import { adminSupabase } from './adminSupabaseClient'
import { useSupportLive } from '../support/useSupportLive'

async function adminAccess() {
  const { data } = await adminSupabase.auth.getSession()
  if (!data.session) throw new Error('Sign in again.')
  return { role: 'admin', token: data.session.access_token }
}


export default function AdminSupport({ grid, requests, run, saving, refresh }) {
  const [selectedId, setSelectedId] = useState('')
  const [notes, setNotes] = useState('')
  const [messages, setMessages] = useState([])
  const [reply, setReply] = useState('')
  const [error, setError] = useState('')
  const selected = requests.find((item) => item.id === selectedId)
  const [revision, setRevision] = useState(0)
  const { connection, peerTyping, reportTyping, receipts, reportReceipt } = useSupportLive(adminAccess, () => {
    refresh()
    setRevision(value => value + 1)
  }, selected?.id)

  useEffect(() => {
    if (!selectedId) return
    let active = true
    adminService.supportMessages(selectedId).then((rows) => { if (active) setMessages(rows) }).catch((problem) => { if (active) setError(problem.message) })
    return () => { active = false }
  }, [selectedId, revision])

  const choose = (item) => {
    if (saving || selectedId === item.id) return
    setSelectedId(item.id)
    setNotes(item.admin_notes || '')
    setMessages([])
    setReply('')
    setError('')
  }

  return <>
    <p role="status" className="admin-guidance">{connection}</p>
    <DataTable {...grid} label="Support requests" dateLabel="Received" filters={[
      ['category', 'Category', ['account_access', 'compromised_account', 'appeal', 'general']],
      ['priority', 'Priority', ['low', 'normal', 'high', 'urgent']],
      ['status', 'Status', ['open', 'in_progress', 'resolved', 'closed']],
    ]} columns={[
      ['Request', 'subject'], ['Account email', 'contact_email'], ['Category', 'category'],
      ['Priority', 'priority'], ['Status', 'status'], ['Received', 'created_at'],
    ]}>{item => <>
        <td><button type="button" className="admin-table-link" onClick={() => choose(item)}>{item.subject}</button><small>{item.message.slice(0, 120)}</small></td>
        <td>{item.contact_email || '—'}</td><td>{item.category.replaceAll('_', ' ')}</td>
        <td><select aria-label={`Priority for ${item.subject}`} value={item.priority} disabled={saving} onChange={(event) => run(() => adminService.updateSupport(item.id, { priority: event.target.value }), 'Priority updated.')}><option>low</option><option>normal</option><option>high</option><option>urgent</option></select></td>
        <td><select aria-label={`Status for ${item.subject}`} value={item.status} disabled={saving} onChange={(event) => run(() => adminService.updateSupport(item.id, { status: event.target.value }), 'Request status updated.')}><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select></td>
        <td>{dateLabel(item.created_at)}</td>
    </>}</DataTable>
    {selected && <section className="admin-review" aria-label="Support request details">
      <h2>{selected.subject}</h2><p>{selected.contact_email || 'No contact email'} · {dateLabel(selected.created_at)}</p>
      <h3>Conversation</h3>
      <TicketConversation messages={messages} viewer="admin" original={selected} adminReceipts={adminService.receipts}
        receipts={receipts} reportReceipt={reportReceipt} typing={peerTyping && selected.status !== 'closed'} />
      <form className="admin-action-form" onSubmit={async (event) => {
        event.preventDefault(); reportTyping(false); setError('')
        try {
          const saved = await run(() => adminService.replySupport(selected.id, reply), 'Reply saved to the ticket.')
          if (saved) { setRevision(value => value + 1); setReply('') }
        } catch (problem) { setError(problem.message) }
      }}>
        <label htmlFor="admin-support-reply">Reply visible to the ticket holder</label>
        <textarea id="admin-support-reply" minLength="1" maxLength="4000" required value={reply} disabled={selected.status === 'closed'}
          onBlur={() => reportTyping(false)} onChange={({ target }) => { setReply(target.value); reportTyping(Boolean(target.value.trim())) }} />
        <button className="admin-button" type="submit" disabled={saving || !reply.trim() || selected.status === 'closed'}>Send reply</button>
      </form>
      {error && <p className="admin-message is-error" role="alert">{error}</p>}
      <label htmlFor="admin-support-notes">Internal notes</label>
      <textarea id="admin-support-notes" value={notes} maxLength="5000" onChange={(event) => setNotes(event.target.value)} />
      <button className="admin-button" type="button" disabled={saving} onClick={() => run(() => adminService.updateSupport(selected.id, { admin_notes: notes }), 'Support notes saved.')}>Save notes</button>
      <p className="admin-guidance">The ticket link proves access to this conversation, not ownership of the account email. Verify ownership before restoring access. For an appeal, review the account decision and evidence, then record the outcome in your reply and notes.</p>
    </section>}
  </>
}

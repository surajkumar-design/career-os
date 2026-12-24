import { useEffect, useRef, useState } from 'react'
import DataTable from '../../components/DataTable'
import { dateLabel } from '../../lib/dateLabel'
import { actions, describeAudit } from './auditPresentation'
import './audit.css'

function Changes({ entry, compact = false }) {
  const { changes, fallback } = entry
  if (!changes.length) return <span>{fallback}</span>
  return <>
    {(compact ? changes.slice(0, 1) : changes).map(({ field, text }) =>
      <div className="audit-change" key={field}><small>{field}</small>{text}</div>)}
    {compact && changes.length > 1 && <small>+{changes.length - 1} more</small>}
  </>
}

function AuditDetails({ row, onClose }) {
  const dialog = useRef(null)
  const entry = describeAudit(row)
  useEffect(() => {
    const panel = dialog.current
    panel.showModal()
    return () => panel.close()
  }, [])
  return <dialog className="audit-panel" ref={dialog} aria-labelledby="audit-title"
    onCancel={onClose} onClick={event => { if (event.target === dialog.current) onClose() }}>
    <div className="audit-body">
      <header><span className="form-kicker">Audit details</span>
        <button type="button" className="admin-button admin-button-quiet" onClick={onClose}>Close</button>
      </header>
      <h2 id="audit-title">{entry.action}</h2>
      <dl>
        <dt>Performed by</dt><dd>{row.actor_email || 'Email unavailable'}</dd>
        <dt>Date and time</dt><dd>{dateLabel(row.created_at)}</dd>
        <dt>{row.target_type === 'support_request' ? 'Ticket subject' : 'Target'}</dt><dd>{entry.target}</dd>
        {entry.contact && <><dt>Contact email</dt><dd>{entry.contact}</dd></>}
        {row.details?.reason && <><dt>Reason</dt><dd>{row.details.reason}</dd></>}
      </dl>
      <h3>Changes</h3>
      <Changes entry={entry} />
      <details><summary>Technical references</summary>
        <dl><dt>Audit ID</dt><dd>{row.id}</dd>
          {row.target_type === 'support_request' && <><dt>Ticket ID</dt><dd>{row.target_label || row.target_id}</dd></>}
          <dt>Action code</dt><dd>{row.action}</dd>
        </dl>
        <pre>{JSON.stringify(row.details ?? {}, null, 2)}</pre>
      </details>
    </div>
  </dialog>
}

export default function AdminAudit({ grid }) {
  const [selected, setSelected] = useState(null)
  return <>
    <DataTable {...grid} label="Audit history" placeholder="Search email, action or target type"
      optionLabels={actions} filters={[
        ['target_type', 'Target type', ['user', 'support_request', 'feature_flag', 'service_settings']],
        ['action', 'Action', Object.keys(actions)],
      ]} columns={[
        ['Action', 'action'], ['Performed by', 'actor_email'], ['Target', 'target_type'],
        ['Changes'], ['Date and time', 'created_at'], ['Details'],
      ]}>{row => {
        const entry = describeAudit(row)
        return <>
          <td><strong>{entry.action}</strong></td>
          <td>{row.actor_email || 'Email unavailable'}</td>
          <td>{entry.target}{entry.contact && <small>{entry.contact}</small>}</td>
          <td><Changes entry={entry} compact /></td>
          <td>{dateLabel(row.created_at)}</td>
          <td><button type="button" className="admin-button admin-button-quiet audit-view"
            onClick={() => setSelected(row)}>View details</button></td>
        </>
      }}</DataTable>
    {selected && <AuditDetails row={selected} onClose={() => setSelected(null)} />}
  </>
}

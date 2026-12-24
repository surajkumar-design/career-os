import { dateLabel } from '../../lib/dateLabel'
import DataTable from '../../components/DataTable'
import { adminPageData } from './adminPageData'
const usd = value => value == null ? '—' : '$' + Number(value).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 8})

export default function AdminUsage({ grid, data, onMode, loading }) {
  if (!data) return null
  const { daily, totals, controls, rows } = Array.isArray(data) ? adminPageData(data) : data
  const hasSummary = totals && controls
  if (!Array.isArray(rows)) return <p role="alert">Could not load AI usage. Try refreshing.</p>
  const headers = daily
    ? [['Starts', 'starts'], ['Requests', 'requests']]
    : [['Feature', 'feature'], ['Model', 'model'], ['Result', 'status'], ['Duration', 'duration_ms'], ['Time', 'created_at']]
  return <>
    {hasSummary ? <>
    <div className="admin-stat-grid">
      {[
        ['Requests today', totals.requests || 0, 'All users · UTC'],
        ['Estimated cost', usd(totals.estimated_usd), (totals.unpriced || 0) + ' unpriced requests'],
        ['Reserved', usd(totals.reserved_usd || 0), 'Pending or missing token counts'],
        ['Daily budget', controls.budget ? usd(controls.budget) : 'Off', controls.starts + ' starts · ' + controls.requests + ' requests per user'],
      ].map(([name, value, hint]) => <article className="admin-stat" key={name}>
        <span>{name}</span><strong>{value}</strong><small>{hint}</small>
      </article>)}
    </div>
    <p className="admin-guidance">Configure rates and limits in Service settings. Estimated costs exclude unpriced calls and may differ from provider charges.</p>
    <div className="usage-modes">{['Request history', 'By user today'].map((name, i) =>
      <button key={name} className={'admin-button' + (daily === Boolean(i) ? '' : ' admin-button-quiet')}
        aria-pressed={daily === Boolean(i)} disabled={loading} onClick={() => onMode(Boolean(i))}>{name}</button>)}</div>
    </> : <p className="admin-guidance">Showing request history. Restart the updated API for daily totals and budget controls.</p>}
    <DataTable {...grid} key={String(daily)} data={Array.isArray(data) ? adminPageData(data) : data}
      label="AI usage" dateLabel={daily ? null : 'Request date'}
      filters={daily ? [] : [['status', 'Result', ['pending', 'success', 'error']]]} columns={[
        ['Email', 'user_email'], ...headers, ['Input tokens', 'input_tokens'], ['Output tokens', 'output_tokens'],
        ['Estimated USD', 'estimated_usd'], ['Reserved USD', 'reserved_usd'],
      ]}>{row => <>
        <td>{row.user_email || 'Email unavailable'}</td>
        {daily ? <><td>{row.starts}</td><td>{row.requests}</td></> :
          <><td>{row.feature}</td><td>{row.model}</td><td><span className={'admin-pill ' + (row.status === 'error' ? 'is-alert' : '')}>{row.status}</span></td>
            <td>{row.duration_ms} ms</td><td>{dateLabel(row.created_at)}</td></>}
        <td>{row.input_tokens}</td><td>{row.output_tokens}</td>
        <td>{usd(row.estimated_usd)}</td><td>{usd(row.reserved_usd)}</td>
    </>}</DataTable>
  </>
}

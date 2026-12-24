import Pager from './Pager'
import './dataTable.css'

export default function DataTable({ label, columns, data, onChange, busy, children, placeholder, dateLabel = "Date", fetching = false, filters = [], optionLabels = {} }) {
  const { rows = [], page = 1, per_page: size = 15, query = {}, pages, total, has_more: more, legacy } = data ?? {}
  const apply = form => {
    if (busy) return
    const values = Object.fromEntries(new FormData(form))
    update({ ...values, search: values.search.trim() })
  }
  const start = (page - 1) * size
  const update = changes => onChange(1, { ...query, ...changes })
  return <section className="career-grid" aria-label={label} aria-busy={busy}>
    {!legacy && <div className="grid-tools">
      <label>Rows per page <select disabled={busy} value={size} onChange={e => update({ per_page: Number(e.target.value) })}>
        {[10, 15, 25, 50, 100].map(n => <option key={n}>{n}</option>)}
      </select></label>
      <form key={JSON.stringify(query)} onSubmit={event => { event.preventDefault(); apply(event.currentTarget) }} className="grid-filters">
        <label>Search<input disabled={busy} type="search" name="search" aria-label={'Search ' + label}
          placeholder={placeholder || 'Search ' + label} maxLength={120} defaultValue={query.search ?? ''} /></label>
        {filters.map(([name, title, options]) => <label key={name}>{title}
          <select disabled={busy} name={name} defaultValue={query[name] ?? ''}>
            <option value="">All</option>
            {options.map(value => <option key={value} value={value}>
              {optionLabels[value] ?? value.replaceAll('_', ' ').replace(/^./, c => c.toUpperCase())}
            </option>)}
          </select>
        </label>)}
        {dateLabel && <>
          <label>{dateLabel} from<input disabled={busy} type="date" name="from" defaultValue={query.from}
            onChange={e => { e.target.form.elements.to.min = e.target.value }} /></label>
          <label>To<input disabled={busy} type="date" name="to" min={query.from} defaultValue={query.to} /></label>
        </>}
        <button className="grid-apply" disabled={busy}>
          {fetching && <span className="grid-spinner" aria-hidden="true" />}
          {fetching ? 'Loading...' : 'Apply'}
        </button>
        <button type="button" className="grid-clear" disabled={busy} onClick={event => {
          const form = event.currentTarget.form
          form.reset()
          form.querySelectorAll('input,select').forEach(field => { field.value = '' })
          if (form.elements.to) form.elements.to.min = ''
          onChange(1, { per_page: size })
        }}>Clear</button>
      </form>
    </div>}
    {fetching && <div className="grid-loading" role="status">Loading {label.toLowerCase()}...</div>}
    <div className="grid-scroll" tabIndex={0} role="region" aria-label={label + ' records'}>
      <table aria-label={label} inert={fetching}><thead><tr><th scope="col">S.No.</th>
        {columns.map(([name, field]) => {
          const active = field && field === query.sort
          return <th key={name} scope="col"
            aria-sort={active ? (query.descending ? 'descending' : 'ascending') : undefined}>
            {field && !legacy ? <button type="button" disabled={busy}
              onClick={() => update({ sort: field, descending: Boolean(active && !query.descending) })}>
              {name} <span aria-hidden="true">{active ? (query.descending ? '\u2193' : '\u2191') : '\u2195'}</span>
            </button> : name}
          </th>
        })}
      </tr></thead><tbody>
        {rows.map((row, index) => <tr key={row.id ?? row.user_id ?? index}>
          <td>{start + index + 1}</td>{children(row)}
        </tr>)}
        {!rows.length && <tr><td colSpan={columns.length + 1}>{busy ? 'Loading...' : query.search || query.from || query.to || filters.some(([name]) => query[name]) ? 'No matching records.' : 'No records yet.'}</td></tr>}
      </tbody></table>
    </div>
    <div className="grid-footer">
      <span role="status">{`Showing ${rows.length ? start + 1 : 0}-${rows.length ? start + rows.length : 0}`}{total != null && ` of ${total}`}</span>
      <Pager label={label + ' pages'} page={page} pages={pages} hasMore={more} disabled={busy}
        onPage={next => onChange(next, query)} />
    </div>
  </section>
}

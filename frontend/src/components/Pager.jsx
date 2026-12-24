import './pager.css'

export default function Pager({ page = 1, pages, hasMore, onPage, disabled, label }) {
  return <nav className="record-pager" aria-label={label}>
    <button type="button" disabled={disabled || page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
    <span aria-live="polite">Page {page}{pages ? ' of ' + pages : ''}</span>
    <button type="button" disabled={disabled || !(hasMore ?? page < pages)} onClick={() => onPage(page + 1)}>Next</button>
  </nav>
}

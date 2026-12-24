export function localPage(rows, query, page) {
  const { search, sort, descending, per_page: size = 10 } = query
  const needle = search?.trim().toLowerCase()
  const matches = rows.filter(row => {
    if (query.status && row.status !== query.status) return false
    if (query.from && (!row.applied_at || row.applied_at < query.from)) return false
    if (query.to && (!row.applied_at || row.applied_at > query.to)) return false
    return !needle || ['company', 'role', 'location', 'status', 'notes', 'applied_at'].some(key =>
      row[key]?.toLowerCase().includes(needle))
  })
  if (sort) matches.sort((a, b) => (descending ? -1 : 1) *
    String(a[sort] ?? '').localeCompare(String(b[sort] ?? ''), undefined, { numeric: true, sensitivity: 'base' }))
  const pages = Math.max(1, Math.ceil(matches.length / size))
  const current = Math.min(page, pages)
  return { rows: matches.slice((current - 1) * size, current * size), page: current,
    pages, total: matches.length, per_page: size, query }
}

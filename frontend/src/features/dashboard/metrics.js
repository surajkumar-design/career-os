export function summarize(rows) {
  const counts = {}
  for (const { status } of rows) counts[status] = (counts[status] || 0) + 1
  const submitted = rows.length - (counts.saved || 0)
  const advanced = (counts.interviewing || 0) + (counts.offer || 0)
  return { counts, share: submitted ? Math.round(100 * advanced / submitted) : null }
}

export function trend(rows, monthly, now = new Date()) {
  const buckets = Array.from({ length: monthly ? 6 : 7 }, (_, i) => {
    const date = monthly ? new Date(now.getFullYear(), now.getMonth() - 5 + i, 1)
      : new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i)
    const label = date.toLocaleDateString('en-US', monthly ? { month: 'short' } : { weekday: 'short' })
    return { date, label, count: 0 }
  })
  for (const row of rows) {
    if (row.status === 'saved') continue
    const date = new Date(row.applied_at ? row.applied_at + 'T00:00:00' : row.created_at)
    if (date > now) continue
    const bucket = buckets.findLast(item => item.date <= date)
    if (bucket) bucket.count++
  }
  return buckets
}

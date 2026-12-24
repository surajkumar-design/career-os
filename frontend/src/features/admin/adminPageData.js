export function adminPageData(payload, page = 1) {
  // Older servers return the entire available result as an array.
  if (Array.isArray(payload)) {
    const size = 15
    const current = Math.max(1, Math.min(page, Math.ceil(payload.length / size)))
    return {
      rows: payload.slice((current - 1) * size, current * size),
      page: current, total: payload.length, pages: Math.max(1, Math.ceil(payload.length / size)),
      has_more: current * size < payload.length,
      legacy: true,
    }
  }
  if (!Array.isArray(payload?.rows)) {
    throw new Error('Unexpected admin response. Refresh after restarting the API.')
  }
  return payload
}

// Send local calendar boundaries as instants, including the entire final day.
export function tableParams(query, page, daily) {
  const { from, to, ...rest } = query
  const params = new URLSearchParams({ ...rest, page, daily })
  if (from) params.set('start_at', new Date(from + 'T00:00:00').toISOString())
  if (to) {
    const end = new Date(to + 'T00:00:00')
    end.setDate(end.getDate() + 1)
    params.set('end_before', end.toISOString())
  }
  return params
}

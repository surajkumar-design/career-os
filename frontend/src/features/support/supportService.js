const apiUrl = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')

export async function submitSupportRequest(values) {
  let response
  try {
    response = await fetch(`${apiUrl}/api/support-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
    })
  } catch {
    throw new Error('Could not reach Career OS support. Please try again later.')
  }
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(typeof payload?.detail === 'string' ? payload.detail : 'Could not send your request. Please try again.')
  }
  return payload
}

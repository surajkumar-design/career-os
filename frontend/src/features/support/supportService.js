const apiUrl = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')

async function jsonRequest(path, { method = 'GET', body, token, ticketToken } = {}) {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(ticketToken ? { 'X-Ticket-Token': ticketToken } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok) throw new Error(typeof payload?.detail === 'string' ? payload.detail : 'The request could not be completed.')
  return payload
}

export const supportTicket = (id, token) => jsonRequest(`/api/support-requests/${encodeURIComponent(id)}`, { ticketToken: token })
export const replyToTicket = (id, token, message) => jsonRequest(`/api/support-requests/${encodeURIComponent(id)}/messages`, { method: 'POST', body: { token, message } })
export const secureAccount = (token, reason) => jsonRequest('/api/account/secure', { method: 'POST', token, body: { reason } })
export const accountWarnings = (token) => jsonRequest('/api/account/warnings', { token })
export const startRecovery = (email) => jsonRequest('/api/account/recovery-requests', { method: 'POST', body: { email } })
export const completeRecovery = (token, challenge_id) => jsonRequest('/api/account/recovery-complete', { method: 'POST', token, body: { challenge_id } })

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

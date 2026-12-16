import { supabase } from '../../supabaseClient'

const apiUrl = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')

export async function requestInterviewTurn(payload) {
  const session = await supabase?.auth.getSession()
  const token = session?.data?.session?.access_token
  if (!token || session.error) throw new Error('Sign in again to practice.')
  if (import.meta.env.PROD && !apiUrl.startsWith('https://')) {
    throw new Error('Interview practice is unavailable.')
  }
  let response
  try {
    response = await fetch(apiUrl + '/api/interviews/turn', {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  } catch {
    throw new Error('Could not reach the Career OS API. Check that FastAPI is running.')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(typeof data?.detail === 'string' ? data.detail : 'The interview request failed. Please try again.')
  }
  return data
}

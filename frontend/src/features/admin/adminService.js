import { adminSupabase } from './adminSupabaseClient'

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')

async function request(path, { method = 'GET', body } = {}) {
  if (!adminSupabase) throw new Error('Supabase is not configured.')
  const { data, error: sessionError } = await adminSupabase.auth.getSession()
  if (sessionError) throw new Error('Could not verify administrator sign-in.')
  if (!data.session?.access_token) throw new Error('Sign in through the administrator portal.')
  const headers = { Authorization: `Bearer ${data.session.access_token}` }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const response = await fetch(`${API_URL}/api/admin${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const payload = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) {
    const error = new Error(payload?.detail || 'The admin request could not be completed.')
    error.status = response.status
    throw error
  }
  return payload
}

export const adminService = {
  check: () => request('/me'),
  async isAdminUser(userId) {
    const { supabase } = await import('../../supabaseClient')
    if (!supabase) throw new Error('Supabase is not configured.')
    const { data, error } = await supabase
      .from('admin_users')
      .select('user_id')
      .eq('user_id', userId)
      .maybeSingle()
    if (error) throw new Error('Could not verify this account role. Apply the admin role-check migration and retry.')
    return Boolean(data?.user_id)
  },
  overview: () => request('/overview'),
  users: (search, page = 1) => request(`/users?search=${encodeURIComponent(search)}&page=${page}`),
  reviewUser: (id) => request(`/users/${encodeURIComponent(id)}/review`),
  setRestriction: (id, values) => request(`/users/${encodeURIComponent(id)}/restriction`, { method: 'PATCH', body: values }),
  warnUser: (id, values) => request(`/users/${encodeURIComponent(id)}/warning`, { method: 'POST', body: values }),
  support: (status = '') => request(`/support-requests${status ? `?status=${status}` : ''}`),
  updateSupport: (id, values) => request(`/support-requests/${encodeURIComponent(id)}`, { method: 'PATCH', body: values }),
  supportMessages: (id) => request(`/support-requests/${encodeURIComponent(id)}/messages`),
  receipts: (id, ids, status) => request(`/support-requests/${encodeURIComponent(id)}/receipts`, { method: 'POST', body: { ids, status } }),
  replySupport: (id, message) => request(`/support-requests/${encodeURIComponent(id)}/messages`, { method: 'POST', body: { message } }),
  features: () => request('/features'),
  setFeature: (key, enabled) => request(`/features/${encodeURIComponent(key)}`, { method: 'PATCH', body: { enabled } }),
  settings: () => request('/settings'),
  updateSettings: (values) => request('/settings', { method: 'PATCH', body: values }),
  usage: () => request('/usage'),
  audit: () => request('/audit'),
}

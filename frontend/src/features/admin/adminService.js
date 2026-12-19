import { getApiAuthHeaders, getApiJsonHeaders } from '../../lib/apiClient'

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')

async function request(path, { method = 'GET', body } = {}) {
  const headers = body === undefined ? await getApiAuthHeaders() : await getApiJsonHeaders()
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
  setBan: (id, enabled) => request(`/users/${encodeURIComponent(id)}/ban`, { method: 'PATCH', body: { enabled } }),
  support: (status = '') => request(`/support-requests${status ? `?status=${status}` : ''}`),
  updateSupport: (id, values) => request(`/support-requests/${encodeURIComponent(id)}`, { method: 'PATCH', body: values }),
  features: () => request('/features'),
  setFeature: (key, enabled) => request(`/features/${encodeURIComponent(key)}`, { method: 'PATCH', body: { enabled } }),
  settings: () => request('/settings'),
  updateSettings: (values) => request('/settings', { method: 'PATCH', body: values }),
  usage: () => request('/usage'),
  audit: () => request('/audit'),
}

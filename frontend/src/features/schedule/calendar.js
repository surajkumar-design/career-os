import { getApiJsonHeaders } from '../../lib/apiClient.js'

const base = (import.meta.env?.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')
const flowKey = 'career-calendar-consent'

export async function calendar(action, body) {
  const response = await fetch(base + '/api/calendar/' + action, {
    method: action === 'status' ? 'GET' : 'POST',
    headers: await getApiJsonHeaders(),
    cache: 'no-store',
    body: body && JSON.stringify(body),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) throw new Error(typeof result?.detail === 'string' ? result.detail : 'Calendar unavailable. Try again later.')
  return result
}

export async function connect(userId) {
  const { url, state, verifier } = await calendar('authorize')
  sessionStorage.setItem(flowKey, JSON.stringify({ state, verifier, userId, expires: Date.now() + 600000 }))
  window.location.assign(url)
}

export async function finishConnection(userId) {
  const params = new URLSearchParams(window.location.search)
  window.history.replaceState(window.history.state, '', window.location.pathname)
  const flow = JSON.parse(sessionStorage.getItem(flowKey) || 'null')
  sessionStorage.removeItem(flowKey)
  if (!flow || flow.userId !== userId || params.get('state') !== flow.state || Date.now() > flow.expires) {
    throw new Error('Calendar connection expired. Start again in Connected apps.')
  }
  if (!params.get('code') || params.has('error')) throw new Error('Calendar connection cancelled.')
  await calendar('exchange', { code: params.get('code'), verifier: flow.verifier })
}

export function suggestedJob(invite, jobs) {
  const normalize = text => ' ' + text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' '
  const text = normalize([invite.round, invite.interviewer].join(' '))
  const matches = jobs.filter(job => text.includes(normalize(job.company)))
  const exact = matches.filter(job => text.includes(normalize(job.role)))
  return exact.length === 1 ? exact[0] : matches.length === 1 ? matches[0] : null
}

export function localInput(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export function joinUrl(value) {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url : null
  } catch { return null }
}

export function isDue(item, now) {
  const left = Date.parse(item.starts_at) - now
  return item.status === 'scheduled' && left > 0 &&
    ((item.reminder_day && left <= 86400000) || (item.reminder_half_hour && left <= 1800000))
}

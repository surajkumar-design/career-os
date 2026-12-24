export const actions = {
  user_lock: 'Locked account', user_unlock: 'Unlocked account',
  user_ban: 'Banned account', user_unban: 'Unbanned account', user_warn: 'Issued warning',
  support_request_updated: 'Updated ticket', support_reply: 'Replied to ticket',
  feature_flag_changed: 'Updated feature', service_settings_changed: 'Updated settings',
}

const names = {
  maintenance_mode: 'Maintenance mode', interview_requests_per_10_minutes: 'Requests per 10 minutes',
  ai_controls: 'Mock interview limits and pricing', starts: 'Daily starts per user',
  requests: 'Daily requests per user', budget: 'Daily budget (USD)',
  input_rate: 'Input USD per million tokens', output_rate: 'Output USD per million tokens',
  resume_match: 'Resume matching', resume_readability: 'Resume readability',
  resume_uploads: 'Resume uploads', mock_interviews: 'Mock interviews',
}

function readable(value) {
  if (typeof value === 'boolean') return value ? 'Enabled' : 'Disabled'
  if (value == null) return 'Not recorded'
  return names[value] ?? String(value).replaceAll('_', ' ').replace(/^./, c => c.toUpperCase())
}

export function describeAudit(row) {
  const data = row.details ?? {}
  const before = data.previous ?? {}
  const ref = row.target_label || row.target_id
  const changes = []
  function add(field, oldValue, value) {
    if (value == null || oldValue === value) return
    const text = oldValue == null ? readable(value) : readable(oldValue) + ' \u2192 ' + readable(value)
    changes.push({ field: readable(field), text })
  }
  let target = readable(row.target_type || 'System')
  let contact
  let action = actions[row.action] ?? readable(row.action)
  switch (row.target_type) {
    case 'support_request':
      target = row.ticket?.subject || 'Support ticket unavailable'
      contact = row.ticket?.contact_email
      if (row.action === 'support_request_updated' && data.status === 'resolved') action = 'Resolved ticket'
      if (row.action === 'support_request_updated' && data.status === 'closed') action = 'Closed ticket'
      add('status', before.status, data.status)
      add('priority', before.priority, data.priority)
      if (data.notes_updated) changes.push({ field: 'Internal notes', text: 'Updated' })
      break
    case 'user':
      target = row.target_label || 'Email unavailable'
      add('state', before.state, data.state)
      break
    case 'feature_flag':
      target = readable(ref || 'Feature')
      if (typeof data.enabled === 'boolean') action = data.enabled ? 'Enabled feature' : 'Disabled feature'
      add('availability', before.enabled, data.enabled)
      break
    case 'service_settings': {
      const keys = ['maintenance_mode', 'interview_requests_per_10_minutes', 'ai_controls'].filter(key => key in data)
      target = keys.length === 1 ? readable(keys[0]) : 'Service settings'
      for (const key of keys) {
        if (key === 'ai_controls') {
          for (const [field, value] of Object.entries(data[key] ?? {})) add(field, before[key]?.[field], value)
        } else add(key, before[key], data[key])
      }
      break
    }
  }
  const fallback = { support_reply: 'Reply sent', user_warn: 'Warning recorded' }[row.action]
  return { action, target, contact, changes, fallback: fallback || 'No change details recorded' }
}

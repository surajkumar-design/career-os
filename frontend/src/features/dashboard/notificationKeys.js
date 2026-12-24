export function interviewKey(row, now) {
  const start = Date.parse(row.starts_at)
  const windowMinutes = row.reminder_half_hour && start - now <= 1800000 ? 30 : 1440
  return 'interview-' + row.id + '-' + start + '-' + windowMinutes
}

export function followUpKey(item) {
  return 'followup-' + item.id + '-' + item.date
}

export function notificationItems(interviews, reminders, today, now, enabled, resetAt) {
  const items = resetAt ? [{ key: 'usage-' + Date.parse(resetAt), type: 'usage', to: '/settings?tab=usage' }] : []
  if (enabled) {
    for (const row of interviews) {
      items.push({ key: interviewKey(row, now), type: 'interview', row, to: '/schedule?job=' + row.application_id })
    }
    for (const row of reminders) {
      if (!row.done && row.date <= today) items.push({ key: followUpKey(row), type: 'followup', row, to: '/reminders' })
    }
  }
  return items
}

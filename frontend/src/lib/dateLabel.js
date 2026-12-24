const timestamp = new Intl.DateTimeFormat('en-US', {
  year: 'numeric', month: 'short', day: 'numeric',
  hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true,
})

const messageTime = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
})

export function dateLabel(value, compact = false) {
  const date = new Date(value)
  if (!value || Number.isNaN(date.getTime())) return '\u2014'
  return (compact ? messageTime : timestamp).format(date)
}

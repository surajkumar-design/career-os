export function prepSelection(jobs, events, now, selectedId) {
  const upcoming = events.filter(row => row.status === 'scheduled' && Date.parse(row.ends_at) > now)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
  const job = selectedId ? jobs.find(item => item.id === selectedId) :
    jobs.find(item => item.id === upcoming[0]?.application_id) ||
    jobs.find(item => item.status === 'interviewing') || jobs[0]
  return { job, rounds: upcoming.filter(row => row.application_id === job?.id) }
}

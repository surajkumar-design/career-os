const fields = 'id, company, role, status, job_url, location, applied_at, notes, created_at'

async function getSupabase() {
  return (await import('../../supabaseClient')).supabase
}

export const applicationStatuses = [
  { value: 'saved', label: 'Saved' },
  { value: 'applied', label: 'Applied' },
  { value: 'interviewing', label: 'Interviewing' },
  { value: 'offer', label: 'Offer' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'withdrawn', label: 'Withdrawn' },
]

export const emptyApplication = () => ({
  company: '', role: '', status: 'saved', job_url: '', location: '', applied_at: '', notes: '',
})

function unwrap({ data, error }) {
  if (error) throw new Error(error.message || 'The application request failed.')
  return data
}

export async function listApplications() {
  const supabase = await getSupabase()
  const rows = []
  const batch = 500
  while (true) {
    const result = await supabase.from('job_applications').select(fields, { count: 'exact' })
      .order('created_at', { ascending: false }).order('id').range(rows.length, rows.length + batch - 1)
    const items = unwrap(result)
    rows.push(...items)
    if (!items.length || rows.length >= result.count) return rows
  }
}

export async function saveApplication(form, id) {
  const supabase = await getSupabase()
  const payload = {
    company: form.company.trim(),
    role: form.role.trim(),
    status: form.status,
    job_url: form.job_url.trim() || null,
    location: form.location.trim() || null,
    applied_at: form.applied_at || null,
    notes: form.notes.trim() || null,
  }
  if (!payload.company || !payload.role) throw new Error('Company and role are required.')
  const query = id
    ? supabase.from('job_applications').update(payload).eq('id', id)
    : supabase.from('job_applications').insert(payload)
  return unwrap(await query.select(fields).single())
}

export async function deleteApplication(id) {
  const supabase = await getSupabase()
  unwrap(await supabase.from('job_applications').delete().eq('id', id))
}

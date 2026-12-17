export async function getApiAuthHeaders() {
  const { supabase } = await import('../supabaseClient')
  if (!supabase) throw new Error('Supabase is not configured.')

  const { data, error } = await supabase.auth.getSession()
  if (error) throw new Error('Could not verify your sign-in. Please sign in again.')
  if (!data.session?.access_token) throw new Error('Please sign in to use this feature.')

  return { Authorization: `Bearer ${data.session.access_token}` }
}

export async function getApiJsonHeaders() {
  return { ...(await getApiAuthHeaders()), 'Content-Type': 'application/json' }
}

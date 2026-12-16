async function getSupabase() {
  return (await import('../../supabaseClient')).supabase
}

function readableError(error) {
  if (['42703', 'PGRST204'].includes(error.code)) {
    return new Error('Preparation notes storage is not ready. Run the add_interview_preparation_notes migration in Supabase SQL Editor.')
  }
  return new Error(error.message || 'Could not access interview preparation notes.')
}

export async function getPreparationNotes(applicationId) {
  const supabase = await getSupabase()
  const { data, error } = await supabase.from('job_applications')
    .select('preparation_notes')
    .eq('id', applicationId)
    .single()
  if (error) throw readableError(error)
  return data.preparation_notes ?? ''
}

export async function savePreparationNotes(applicationId, notes) {
  const supabase = await getSupabase()
  const { error } = await supabase.from('job_applications')
    .update({ preparation_notes: notes })
    .eq('id', applicationId)
    .select('id')
    .single()
  if (error) throw readableError(error)
}

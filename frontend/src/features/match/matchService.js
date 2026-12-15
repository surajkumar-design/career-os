import { supabase } from '../../supabaseClient'

const apiUrl = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')

function databaseError(error) {
  if (['42703', 'PGRST204'].includes(error.code)) {
    return new Error('Match storage is not ready. Run the add_application_matches migration in Supabase SQL Editor.')
  }
  return new Error(error.message || 'Could not access the saved match.')
}

export async function getSavedMatch(applicationId) {
  const { data, error } = await supabase.from('job_applications')
    .select('job_description, resume_text, match_report, match_analyzed_at')
    .eq('id', applicationId).single()
  if (error) throw databaseError(error)
  return data
}

export async function analyzeMatch({ resumeText, jobDescription }) {
  let response
  try {
    response = await fetch(apiUrl + '/api/matches/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resume_text: resumeText, job_description: jobDescription }),
    })
  } catch {
    throw new Error('Could not reach the Career OS API. Check that FastAPI is running and its URL is configured.')
  }
  if (!response.ok) {
    throw new Error(response.status === 422
      ? 'Enter at least 20 characters in both fields.'
      : 'The analysis request failed. Please try again.')
  }
  return response.json()
}

export async function saveMatch(applicationId, { resumeText, jobDescription, report }) {
  const { error } = await supabase.from('job_applications').update({
    resume_text: resumeText,
    job_description: jobDescription,
    match_report: report,
    match_analyzed_at: new Date().toISOString(),
  }).eq('id', applicationId).select('id').single()
  if (error) throw databaseError(error)
}

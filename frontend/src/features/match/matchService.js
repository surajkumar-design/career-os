import { getApiAuthHeaders, getApiJsonHeaders } from '../../lib/apiClient'

const apiUrl = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')

async function getSupabase() {
  return (await import('../../supabaseClient')).supabase
}

function databaseError(error) {
  if (['42703', 'PGRST204'].includes(error.code)) {
    return new Error('Match storage is not ready. Run the add_application_matches migration in Supabase SQL Editor.')
  }
  return new Error(error.message || 'Could not access the saved match.')
}

export async function getSavedMatch(applicationId) {
  const supabase = await getSupabase()
  const { data, error } = await supabase.from('job_applications')
    .select('job_description, resume_text, match_report, match_analyzed_at')
    .eq('id', applicationId).single()
  if (error) throw databaseError(error)
  return data
}

export async function analyzeMatch({ resumeText, jobDescription }) {
  const headers = await getApiJsonHeaders()
  let response
  try {
    response = await fetch(apiUrl + '/api/matches/analyze', {
      method: 'POST',
      headers,
      body: JSON.stringify({ resume_text: resumeText, job_description: jobDescription }),
    })
  } catch {
    throw new Error('Could not reach the Career OS API. Check that FastAPI is running and its URL is configured.')
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    throw new Error(typeof data?.detail === 'string' ? data.detail : 'The analysis request failed. Please try again.')
  }
  return response.json()
}

export async function extractResume(file) {
  const extension = file.name.split('.').pop()?.toLowerCase()
  if (!['pdf', 'docx'].includes(extension)) throw new Error('Choose a PDF or DOCX file.')
  if (file.size > 5 * 1024 * 1024) throw new Error('The file must be 5 MB or smaller.')

  const body = new FormData()
  body.append('file', file)
  const headers = await getApiAuthHeaders()
  let response
  try {
    response = await fetch(apiUrl + '/api/resumes/extract', { method: 'POST', headers, body })
  } catch {
    throw new Error('Could not reach the Career OS API. Check that FastAPI is running.')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(typeof data?.detail === 'string' ? data.detail : 'Could not extract the resume.')
  if (typeof data?.text !== 'string') throw new Error('The API returned an invalid extraction result.')
  return data.text
}

export async function analyzeReadability(resumeText) {
  const headers = await getApiJsonHeaders()
  let response
  try {
    response = await fetch(apiUrl + '/api/resumes/readability', {
      method: 'POST',
      headers,
      body: JSON.stringify({ resume_text: resumeText }),
    })
  } catch {
    throw new Error('Could not reach the Career OS API. Check that FastAPI is running.')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(typeof data?.detail === 'string' ? data.detail : 'The readability check failed. Please try again.')
  return data
}

export async function saveMatch(applicationId, { resumeText, jobDescription, report }) {
  const supabase = await getSupabase()
  const { error } = await supabase.from('job_applications').update({
    resume_text: resumeText,
    job_description: jobDescription,
    match_report: report,
    match_analyzed_at: new Date().toISOString(),
  }).eq('id', applicationId).select('id').single()
  if (error) throw databaseError(error)
}

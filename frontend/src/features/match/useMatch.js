import { useEffect, useState } from 'react'
import { analyzeMatch, analyzeReadability, extractResume, getSavedMatch, saveMatch } from './matchService'

export function useMatch(applicationId) {
  const [resumeText, setResumeText] = useState('')
  const [jobDescription, setJobDescription] = useState('')
  const [report, setReport] = useState(null)
  const [readabilityReport, setReadabilityReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [errorTarget, setErrorTarget] = useState('')
  const [notice, setNotice] = useState('')
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    let active = true
    getSavedMatch(applicationId).then((saved) => {
      if (!active) return
      setResumeText(saved.resume_text ?? '')
      setJobDescription(saved.job_description ?? '')
      setReport(saved.match_report?.version === 1 ? saved.match_report : null)
    }).catch((loadError) => {
      if (active) { setError(loadError.message); setErrorTarget('general') }
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [applicationId])

  const changeText = (setter, value) => {
    setter(value)
    setReport(null)
    if (setter === setResumeText) setReadabilityReport(null)
    setDirty(true)
    setNotice('')
    setError('')
    setErrorTarget('')
  }

  const analyze = async () => {
    setBusy('analyzing')
    setError('')
    setNotice('')
    try {
      setReport(await analyzeMatch({ resumeText, jobDescription }))
      setDirty(true)
    } catch (analysisError) {
      setError(analysisError.message)
      setErrorTarget('analyze')
    } finally {
      setBusy('')
    }
  }

  const upload = async (file) => {
    setBusy('uploading')
    setError('')
    setNotice('')
    try {
      const text = await extractResume(file)
      setResumeText(text)
      setReport(null)
      setReadabilityReport(null)
      setDirty(true)
      setNotice('Resume text extracted. Review it before analyzing.')
    } catch (uploadError) {
      setError(uploadError.message)
      setErrorTarget('upload')
    } finally {
      setBusy('')
    }
  }

  const checkReadability = async () => {
    setBusy('readability')
    setError('')
    setNotice('')
    try {
      setReadabilityReport(await analyzeReadability(resumeText))
    } catch (readabilityError) {
      setError(readabilityError.message)
      setErrorTarget('readability')
    } finally {
      setBusy('')
    }
  }

  const save = async () => {
    if (!report) return
    setBusy('saving')
    setError('')
    setNotice('')
    try {
      await saveMatch(applicationId, { resumeText, jobDescription, report })
      setDirty(false)
      setNotice('Match saved to this application.')
    } catch (saveError) {
      setError(saveError.message)
      setErrorTarget('general')
    } finally {
      setBusy('')
    }
  }

  return {
    resumeText, jobDescription, report, readabilityReport, loading, busy, error, errorTarget, notice, dirty,
    analyze, checkReadability, save, upload,
    changeResume: (value) => changeText(setResumeText, value),
    changeDescription: (value) => changeText(setJobDescription, value),
  }
}

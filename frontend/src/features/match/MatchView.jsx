import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import Brand from '../../components/Brand'
import ScreenshotImport from '../../components/ScreenshotImport'
import { useMatch } from './useMatch'
import ReadabilityReport from './ReadabilityReport'
import { useFeatureAvailability } from '../../lib/useFeatureAvailability'
import './match.css'

function MatchReport({ report }) {
  const skills = Array.isArray(report.skills) ? report.skills : []
  return (
    <section className="match-report" aria-labelledby="report-title">
      <div className="report-heading">
        <div>
          <p className="form-kicker">Analysis result</p>
          <h2 id="report-title">Skill coverage</h2>
          <p>Recognized skills mentioned in the job description and your resume.</p>
        </div>
        <div className="coverage-number" aria-label="Recognized skill coverage">
          <strong>{report.coverage_percent == null ? '—' : report.coverage_percent + '%'}</strong>
          <span>{report.found_count} of {report.skill_count} found</span>
        </div>
      </div>
      {skills.length === 0 ? (
        <p className="report-empty">No recognized skills were found in the job description. Add more detail about the role and try again.</p>
      ) : (
        <div className="evidence-list">
          {skills.map((skill) => (
            <article className="evidence-card" key={skill.skill}>
              <div className="evidence-title">
                <h3>{skill.skill}</h3>
                <span className={'status-pill ' + (skill.status === 'found' ? 'status-offer' : 'status-interviewing')}>
                  {skill.status === 'found' ? 'Mention found' : 'No mention found'}
                </span>
              </div>
              <p><strong>Job description</strong><span>{skill.job_excerpt}</span></p>
              {skill.resume_excerpt
                ? <p><strong>Resume</strong><span>{skill.resume_excerpt}</span></p>
                : <p className="evidence-missing">No matching mention found in the resume text.</p>}
            </article>
          ))}
        </div>
      )}
      <p className="report-disclaimer">This compares recognized terms. It cannot verify experience, interpret every requirement, or predict an employer’s ATS decision.</p>
    </section>
  )
}

export default function MatchView({ application }) {
  const match = useMatch(application.id)
  const unavailable = useFeatureAvailability()
  const uploadUnavailable = unavailable('resume_uploads')
  const matchUnavailable = unavailable('resume_match')
  const readabilityUnavailable = unavailable('resume_readability')

  useEffect(() => {
    if (!match.dirty) return undefined
    const warn = (event) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [match.dirty])

  const confirmNavigation = (event) => {
    if (match.dirty && !window.confirm('Leave this view and discard unsaved changes?')) {
      event.preventDefault()
    }
  }
  const ready = match.resumeText.trim().length >= 20 && match.jobDescription.trim().length >= 20
  const disabled = Boolean(match.loading || match.busy)
  const handleUpload = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || disabled || uploadUnavailable) return
    if (match.resumeText.trim() && !window.confirm('Replace the current resume text with text from this file?')) return
    match.upload(file)
  }

  return (
    <main className="dashboard-shell match-page">
      <header className="dashboard-topbar">
        <Brand onClick={confirmNavigation} />
        <Link className="text-button" to="/applications" onClick={confirmNavigation}>← Applications</Link>
      </header>
      <div className="match-content">
        <div className="match-intro">
          <p className="form-kicker">Resume and job description</p>
          <h1 className="dashboard-title">Resume match</h1>
          <p>{application.role} at {application.company}</p>
        </div>
        <section className="match-input-panel" aria-labelledby="match-input-title">
          <h2 id="match-input-title">Compare the texts</h2>
          <p>Paste the job description or import screenshots. Upload your resume or enter its text. Saving a match stores both texts and the report in Supabase.</p>
          <form onSubmit={(event) => { event.preventDefault(); if (ready && !disabled && !matchUnavailable) match.analyze() }}>
            <div className="resume-upload">
              <label htmlFor="resume-file">Upload resume</label>
              <input id="resume-file" type="file" accept=".pdf,.docx" onChange={handleUpload} disabled={disabled || uploadUnavailable} aria-describedby="resume-file-help" />
              <span id="resume-file-help">PDF or DOCX, up to 5 MB. Scanned PDFs need OCR first. The original file is not saved.</span>
              {uploadUnavailable && <span className="feature-message" role="status">This feature is temporarily unavailable.</span>}
              {match.errorTarget === 'upload' && match.error && <span className="feature-message is-error" role="alert">{match.error}</span>}
              {match.busy === 'uploading' && <span role="status">Extracting resume text…</span>}
            </div>
            <ScreenshotImport value={match.jobDescription} onChange={match.changeDescription} limit={60000} disabled={disabled} />
            <div className="match-fields">
              <label>Job description
                <textarea value={match.jobDescription} onChange={(event) => match.changeDescription(event.target.value)} maxLength={60000} minLength={20} required disabled={disabled} placeholder="Paste the job description and requirements…" />
              </label>
              <label>Resume text
                <textarea value={match.resumeText} onChange={(event) => match.changeResume(event.target.value)} maxLength={60000} minLength={20} required disabled={disabled} placeholder="Paste the relevant resume text…" />
              </label>
            </div>
            <div className="match-actions">
              <div className="feature-action"><button className="primary-button" type="submit" disabled={disabled || !ready || matchUnavailable}>{match.busy === 'analyzing' ? 'Analyzing…' : 'Analyze match'}</button>
                {matchUnavailable && <span className="feature-message" role="status">This feature is temporarily unavailable.</span>}
                {match.errorTarget === 'analyze' && match.error && <span className="feature-message is-error" role="alert">{match.error}</span>}</div>
              <div className="feature-action"><button className="secondary-button" type="button" onClick={match.checkReadability} disabled={disabled || readabilityUnavailable || match.resumeText.trim().length < 20}>{match.busy === 'readability' ? 'Checking…' : 'Check resume readability'}</button>
                {readabilityUnavailable && <span className="feature-message" role="status">This feature is temporarily unavailable.</span>}
                {match.errorTarget === 'readability' && match.error && <span className="feature-message is-error" role="alert">{match.error}</span>}</div>
              {match.report && <button className="secondary-button" type="button" onClick={match.save} disabled={disabled || !match.dirty}>{match.busy === 'saving' ? 'Saving…' : 'Save match'}</button>}
            </div>
          </form>
          {match.loading && <p role="status">Loading saved match…</p>}
          {match.errorTarget === 'general' && match.error && <p className="error-message" role="alert">{match.error}</p>}
          {match.notice && <p className="notice" role="status">{match.notice}</p>}
        </section>
        {match.readabilityReport && <ReadabilityReport report={match.readabilityReport} />}
        {match.report && <MatchReport report={match.report} />}
      </div>
    </main>
  )
}

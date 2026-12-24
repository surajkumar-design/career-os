import ScreenshotImport from '../../components/ScreenshotImport'
import { supabase } from '../../supabaseClient'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Brand from '../../components/Brand'
import { useMockInterview } from './useMockInterview'
import { useFeatureAvailability } from '../../lib/useFeatureAvailability'
import './interview.css'

function SaveRecap({ application, summary }) {
  const [status, setStatus] = useState('')
  async function save() {
    setStatus('saving')
    const { error } = await supabase.from('interview_recaps').insert({ company: application.company, role: application.role, summary })
    setStatus(error ? 'error' : 'saved')
  }
  return <div>
    {status === 'saved' ? <Link to="/interviews">View saved recaps</Link> :
      <button className="secondary-button" type="button" disabled={status === 'saving'} onClick={save}>Save recap to my account</button>}
    {status === 'error' && <p role="alert">Could not save this recap. Try again.</p>}
  </div>
}

export default function MockInterviewView({ application }) {
  const interview = useMockInterview(application)
  const featureUnavailable = useFeatureAvailability()
  const unavailable = featureUnavailable('mock_interviews')
  const [draft, setDraft] = useState('')

  useEffect(() => {
    if (!interview.started || interview.complete) return undefined
    const warn = (event) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [interview.started, interview.complete])

  const confirmNavigation = (event) => {
    if (interview.started && !interview.complete && !window.confirm('Leave this interview session? The transcript will be cleared.')) {
      event.preventDefault()
    }
  }

  const sendAnswer = async (event) => {
    event.preventDefault()
    if (await interview.answer(draft)) setDraft('')
  }

  return (
    <main className="dashboard-shell interview-page">
      <header className="dashboard-topbar">
        <Brand onClick={confirmNavigation} />
        <Link className="text-button" to="/applications" onClick={confirmNavigation}>← Applications</Link>
      </header>
      <div className="interview-content">
        <div className="match-intro">
          <p className="form-kicker">Practice interview</p>
          <h1 className="dashboard-title">Mock interview</h1>
          <p>{application.role} at {application.company}</p>
        </div>
        {!interview.started ? (
          <section className="interview-panel" aria-labelledby="interview-start-title">
            <h2 id="interview-start-title">Get ready to practice</h2>
            <p>Answer five questions one at a time. You’ll get feedback after each answer and a short recap at the end.</p>
            <label className="interview-label" htmlFor="interview-focus">Interview focus</label>
            <select id="interview-focus" value={interview.focus} onChange={(event) => interview.setFocus(event.target.value)} disabled={interview.busy}>
              <option value="behavioral">Behavioral</option>
              <option value="role_specific">Role specific</option>
            </select>
            <ScreenshotImport value={interview.jobDescription} onChange={interview.setJobDescription} limit={8000} disabled={interview.busy} />
            <label className="interview-label" htmlFor="interview-job-description">Job description <span>Optional</span></label>
            <textarea
              id="interview-job-description"
              value={interview.jobDescription}
              onChange={(event) => interview.setJobDescription(event.target.value)}
              maxLength={8000}
              disabled={interview.busy}
              placeholder="Paste the role description to tailor questions to this opportunity…"
            />
            <p className="interview-privacy">The role details, optional job description, and your answers are sent to OpenAI to generate the practice session. The transcript is kept in this browser session and isn’t saved to your application.</p>
            <button className="primary-button" type="button" onClick={interview.start} disabled={interview.busy || unavailable}>
              {interview.busy ? 'Starting…' : 'Start interview'}
            </button>
            {unavailable && <p className="feature-message" role="status">This feature is temporarily unavailable.</p>}
            {interview.error && <p className="error-message interview-error" role="alert">{interview.error}</p>}
          </section>
        ) : (
          <section className="interview-panel interview-session" aria-labelledby="interview-session-title">
            <div className="interview-session-heading">
              <div>
                <p className="form-kicker">{interview.complete ? 'Session complete' : 'Your practice session'}</p>
                <h2 id="interview-session-title">{interview.complete ? 'Interview recap' : 'Question ' + (interview.turns.length + 1) + ' of ' + interview.maximumQuestions}</h2>
              </div>
              <button className="secondary-button" type="button" onClick={interview.reset} disabled={interview.busy}>Start over</button>
            </div>
            <div className="interview-transcript" aria-live="polite">
              {interview.turns.map((turn, index) => (
                <div className="interview-turn" key={index}>
                  <div className="interview-message interview-question"><strong>Interviewer</strong><p>{turn.question}</p></div>
                  <div className="interview-message interview-answer"><strong>Your answer</strong><p>{turn.answer}</p></div>
                  {turn.feedback && <div className="interview-feedback"><strong>Feedback on answer {index + 1}</strong><p>{turn.feedback}</p></div>}
                </div>
              ))}
              {!interview.complete && interview.question && <div className="interview-message interview-question"><strong>Interviewer</strong><p>{interview.question}</p></div>}
              {interview.complete && interview.summary && <div className="interview-summary"><strong>Overall feedback</strong><p>{interview.summary}</p></div>}
            </div>
            {interview.complete && interview.summary && <SaveRecap application={application} summary={interview.summary} />}
            {!interview.complete && (
              <form className="interview-answer-form" onSubmit={sendAnswer}>
                <label className="interview-label" htmlFor="interview-answer">Your answer</label>
                <textarea id="interview-answer" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={4000} required disabled={interview.busy} placeholder="Take a moment to structure your answer…" />
                <div className="interview-form-footer">
                  <span>{draft.length} / 4,000 characters</span>
                  <button className="primary-button" type="submit" disabled={interview.busy || unavailable || !draft.trim()}>{interview.busy ? 'Getting feedback…' : 'Send answer'}</button>
                </div>
                {unavailable && <p className="feature-message" role="status">This feature is temporarily unavailable.</p>}
                {interview.error && <p className="error-message interview-error" role="alert">{interview.error}</p>}
              </form>
            )}
          </section>
        )}
      </div>
    </main>
  )
}

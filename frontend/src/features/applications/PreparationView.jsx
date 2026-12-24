import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import Brand from '../../components/Brand'
import { usePreparation } from './usePreparation'
import './preparation.css'

const prompts = [
  ['Situation', 'What was happening? Give enough context to understand the challenge.'],
  ['Task', 'What were you responsible for achieving?'],
  ['Action', 'What steps did you personally take?'],
  ['Result', 'What changed? Include a concrete result when you can.'],
]

export default function PreparationView({ application }) {
  const preparation = usePreparation(application.id)

  useEffect(() => {
    if (!preparation.dirty) return undefined
    const warn = (event) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [preparation.dirty])

  const confirmNavigation = (event) => {
    if (preparation.dirty && !window.confirm('Leave this view and discard unsaved changes?')) {
      event.preventDefault()
    }
  }

  return (
    <main className="dashboard-shell preparation-page">
      <header className="dashboard-topbar">
        <Brand onClick={confirmNavigation} />
        <Link className="text-button" to={'/preparation?job=' + application.id} onClick={confirmNavigation}>← Interview preparation</Link>
      </header>
      <div className="preparation-content">
        <div className="match-intro">
          <p className="form-kicker">Interview preparation</p>
          <h1 className="dashboard-title">Prepare your stories</h1>
          <p>{application.role} at {application.company}</p>
        </div>
        <div className="preparation-grid">
          <section className="preparation-panel" aria-labelledby="preparation-notes-title">
            <h2 id="preparation-notes-title">Your notes</h2>
            <p>Capture likely questions, examples, questions for the interviewer, or reminders. These notes are private to your account.</p>
            <label className="preparation-label" htmlFor="preparation-notes">Interview preparation notes</label>
            <textarea
              id="preparation-notes"
              value={preparation.notes}
              onChange={(event) => preparation.change(event.target.value)}
              disabled={preparation.loading || preparation.busy}
              maxLength={20000}
              placeholder={'Question: Tell me about a time you solved a difficult problem.\n\nSituation:\nTask:\nAction:\nResult:'}
            />
            <div className="preparation-footer">
              <span>{preparation.notes.length} / 20,000 characters</span>
              <button className="primary-button" type="button" onClick={preparation.save} disabled={preparation.loading || preparation.busy || !preparation.dirty}>
                {preparation.busy ? 'Saving…' : 'Save notes'}
              </button>
            </div>
            {preparation.loading && <p role="status">Loading your notes…</p>}
            {preparation.error && <p className="error-message" role="alert">{preparation.error}</p>}
            {preparation.notice && <p className="notice" role="status">{preparation.notice}</p>}
          </section>
          <aside className="preparation-panel preparation-guide" aria-labelledby="story-guide-title">
            <p className="form-kicker">A simple structure</p>
            <h2 id="story-guide-title">Shape an example with STAR</h2>
            <ol>
              {prompts.map(([label, description]) => (
                <li key={label}><strong>{label}</strong><span>{description}</span></li>
              ))}
            </ol>
          </aside>
        </div>
      </div>
    </main>
  )
}

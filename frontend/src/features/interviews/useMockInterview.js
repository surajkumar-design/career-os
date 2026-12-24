import { useLocation } from 'react-router-dom'
import { usePreferences } from '../settings/preferences'
import { useState } from 'react'
import { requestInterviewTurn } from './interviewService'

const maximumQuestions = 5

export function useMockInterview(application) {
  const { settings } = usePreferences()
  const [focus, setFocus] = useState(settings.interview_focus)
  const { round, description } = useLocation().state || {}
  const [jobDescription, setJobDescription] = useState(() => [
    typeof round === 'string' && round && 'Interview round: ' + round,
    typeof description === 'string' && description,
  ].filter(Boolean).join('\n\n').slice(0, 8000))
  const [question, setQuestion] = useState('')
  const [turns, setTurns] = useState([])
  const [summary, setSummary] = useState('')
  const [started, setStarted] = useState(false)
  const [complete, setComplete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const start = async () => {
    setBusy(true)
    setError('')
    try {
      const result = await requestInterviewTurn({
        company: application.company,
        role: application.role,
        focus,
        job_description: jobDescription,
        question_number: 0,
        history: [],
      })
      setQuestion(result.question)
      setTurns([])
      setSummary('')
      setComplete(false)
      setStarted(true)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  const answer = async (answerText) => {
    if (!answerText.trim() || busy || complete || !question) return false
    setBusy(true)
    setError('')
    const nextTurns = [...turns, { question, answer: answerText.trim(), feedback: '' }]
    const history = nextTurns.flatMap((turn) => [
      { role: 'assistant', content: turn.question },
      { role: 'user', content: turn.answer },
    ])
    try {
      const result = await requestInterviewTurn({
        company: application.company,
        role: application.role,
        focus,
        job_description: jobDescription,
        question_number: nextTurns.length,
        history,
      })
      nextTurns[nextTurns.length - 1].feedback = result.feedback
      setTurns(nextTurns)
      setQuestion(result.question)
      setSummary(result.summary)
      setComplete(result.complete)
      return true
    } catch (requestError) {
      setError(requestError.message)
      return false
    } finally {
      setBusy(false)
    }
  }

  const reset = () => {
    setStarted(false)
    setComplete(false)
    setQuestion('')
    setTurns([])
    setSummary('')
    setError('')
  }

  return {
    focus, setFocus, jobDescription, setJobDescription, question, turns, summary,
    started, complete, busy, error, start, answer, reset, maximumQuestions,
  }
}

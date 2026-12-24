import { useEffect, useRef, useState } from 'react'
import { appendText, checkScreenshots, extractScreenshots } from './screenshotText'
import './screenshotImport.css'

export default function ScreenshotImport({ value, onChange, disabled, limit }) {
  const [draft, setDraft] = useState('')
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const active = useRef(null)
  useEffect(() => () => active.current?.abort(), [])

  async function read(event) {
    const files = Array.from(event.target.files)
    event.target.value = ''
    if (!files.length || active.current) return
    const issue = checkScreenshots(files)
    setError(issue)
    if (issue) return
    const controller = new AbortController()
    active.current = controller
    setProgress('Loading text recognition…')
    try {
      await extractScreenshots(files, controller.signal, setProgress,
        text => setDraft(previous => appendText(previous, text)))
    } catch (problem) {
      if (!controller.signal.aborted) setError(problem instanceof Error && !(problem instanceof DOMException)
        ? problem.message : 'Unable to read the screenshot. Try a clear PNG or JPG.')
    } finally {
      active.current = null
      setProgress('')
    }
  }

  function apply(text) {
    onChange(text)
    setDraft('')
    setError('')
  }
  const combined = appendText(value, draft)
  const locked = disabled || Boolean(progress)
  return <div className="jd-import">
    <label>Import job description from screenshots
      <input type="file" accept="image/png,image/jpeg,image/webp" multiple disabled={locked} onChange={read} />
    </label>
    <small>Choose up to 8 PNG, JPG or WebP images in reading order, 10 MB each. English text recognition runs on this device.</small>
    {progress && <div><span role="status">{progress}</span> <button type="button" onClick={() => active.current?.abort()}>Cancel</button></div>}
    {error && <span role="alert">{error}</span>}
    {draft !== '' && <>
      <label>Review extracted text
        <textarea value={draft} disabled={locked} onChange={event => setDraft(event.target.value)} />
      </label>
      <small>Remove menus, repeated lines and any personal information before using this text. {draft.trim().length.toLocaleString()} of {limit.toLocaleString()} characters.</small>
      {draft.trim().length > limit && <span role="alert">Shorten the extracted text to fit the job description.</span>}
      {value.trim() && combined.length > limit && <span role="alert">The combined text is too long to append.</span>}
      <div className="jd-buttons">
        {value.trim() && <button type="button" disabled={locked || !draft.trim() || combined.length > limit} onClick={() => apply(combined)}>Append to description</button>}
        <button type="button" disabled={locked || !draft.trim() || draft.trim().length > limit} onClick={() => apply(draft.trim())}>
          {value.trim() ? 'Replace description' : 'Use extracted text'}
        </button>
        <button type="button" disabled={locked} onClick={() => setDraft('')}>Discard</button>
      </div>
    </>}
  </div>
}

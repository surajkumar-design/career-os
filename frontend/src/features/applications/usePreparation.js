import { useEffect, useState } from 'react'
import { getPreparationNotes, savePreparationNotes } from './preparationService'

export function usePreparation(applicationId) {
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    getPreparationNotes(applicationId).then((savedNotes) => {
      if (active) setNotes(savedNotes)
    }).catch((loadError) => {
      if (active) setError(loadError.message)
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [applicationId])

  const change = (value) => {
    setNotes(value)
    setDirty(true)
    setError('')
    setNotice('')
  }

  const save = async () => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await savePreparationNotes(applicationId, notes)
      setDirty(false)
      setNotice('Interview preparation notes saved.')
    } catch (saveError) {
      setError(saveError.message)
    } finally {
      setBusy(false)
    }
  }

  return { notes, loading, busy, dirty, error, notice, change, save }
}

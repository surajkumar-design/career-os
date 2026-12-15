import { useEffect, useState } from 'react'
import { deleteApplication, listApplications, saveApplication } from './applicationService'

export function useApplications(userId) {
  const [result, setResult] = useState({ userId: null, data: [], error: '' })
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!userId) return undefined
    let active = true
    listApplications().then((data) => {
      if (active) setResult({ userId, data: data ?? [], error: '' })
    }).catch((error) => {
      if (active) setResult({ userId, data: [], error: error.message || 'Could not load applications.' })
    })
    return () => { active = false }
  }, [userId])

  const save = async (form, id) => {
    setSaving(true)
    setActionError('')
    setNotice('')
    try {
      const item = await saveApplication(form, id)
      setResult((current) => ({
        userId,
        error: '',
        data: id ? current.data.map((entry) => entry.id === id ? item : entry) : [item, ...current.data],
      }))
      setNotice(id ? 'Application updated.' : 'Application added.')
      return true
    } catch (error) {
      setActionError(error.message || 'Could not save this application.')
      return false
    } finally {
      setSaving(false)
    }
  }

  const remove = async (id) => {
    setActionError('')
    setNotice('')
    try {
      await deleteApplication(id)
      setResult((current) => ({ ...current, data: current.data.filter((entry) => entry.id !== id) }))
      setNotice('Application deleted.')
    } catch (error) {
      setActionError(error.message || 'Could not delete this application.')
    }
  }

  const clearMessages = () => { setActionError(''); setNotice('') }
  const current = result.userId === userId
  return {
    applications: current ? result.data : [],
    loading: Boolean(userId && !current),
    error: actionError || (current ? result.error : ''),
    notice, saving, save, remove, clearMessages,
  }
}

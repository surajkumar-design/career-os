import { useCallback, useEffect, useMemo } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { clearApplicationMessages, loadApplications, persistApplication, removeApplication } from './applicationsSlice'

export function useApplications(userId) {
  const dispatch = useDispatch()
  const { items, userId: loadedUserId, loadStatus, error, notice, saving } = useSelector((state) => state.applications)

  useEffect(() => {
    if (!userId) return undefined
    dispatch(loadApplications(userId))
  }, [dispatch, userId])

  const save = useCallback(async (form, id) => {
    try {
      await dispatch(persistApplication({ form, id })).unwrap()
      return true
    } catch {
      return false
    }
  }, [dispatch])

  const remove = useCallback((id) => dispatch(removeApplication(id)), [dispatch])
  const clearMessages = useCallback(() => dispatch(clearApplicationMessages()), [dispatch])
  const currentUser = loadedUserId === userId

  return useMemo(() => ({
    applications: currentUser ? items : [],
    loading: Boolean(userId && (!currentUser || ['idle', 'loading'].includes(loadStatus))),
    error: currentUser ? error : '',
    notice: currentUser ? notice : '',
    saving,
    save,
    remove,
    clearMessages,
  }), [currentUser, items, userId, loadStatus, error, notice, saving, save, remove, clearMessages])
}

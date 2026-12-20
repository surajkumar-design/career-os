import { useCallback, useMemo } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { authenticate, clearAuthMessages, requestPasswordReset, signInWithGoogle, signOut, updatePassword } from './authSlice'

export function useAuth() {
  const dispatch = useDispatch()
  const { user, status, busy, error, notice, recoveryStatus } = useSelector((state) => state.auth)
  const authenticateUser = useCallback((credentials) => dispatch(authenticate(credentials)), [dispatch])
  const signInWithGoogleAccount = useCallback((from) => dispatch(signInWithGoogle(from)), [dispatch])
  const signOutUser = useCallback(() => dispatch(signOut()), [dispatch])
  const sendPasswordReset = useCallback((email) => dispatch(requestPasswordReset(email)), [dispatch])
  const saveNewPassword = useCallback((password) => dispatch(updatePassword(password)).unwrap(), [dispatch])
  const clearMessages = useCallback(() => dispatch(clearAuthMessages()), [dispatch])
  return useMemo(() => ({
    user,
    checking: status !== 'ready',
    busy,
    error,
    notice,
    recoveryStatus,
    authenticate: authenticateUser,
    signInWithGoogle: signInWithGoogleAccount,
    requestPasswordReset: sendPasswordReset,
    updatePassword: saveNewPassword,
    signOut: signOutUser,
    clearMessages,
  }), [user, status, busy, error, notice, recoveryStatus, authenticateUser, signInWithGoogleAccount, sendPasswordReset, saveNewPassword, signOutUser, clearMessages])
}

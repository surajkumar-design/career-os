import { useEffect } from 'react'
import { useDispatch } from 'react-redux'
import { initializeAuth, passwordRecoveryCleared, passwordRecoveryStarted, sessionChanged } from '../features/auth/authSlice'

export default function AuthSessionListener() {
  const dispatch = useDispatch()

  useEffect(() => {
    let active = true
    let subscription
    import('../supabaseClient').then(({ supabase }) => {
      if (!active) return
      if (supabase) {
        const authSubscription = supabase.auth.onAuthStateChange((event, session) => {
          if (event === 'SIGNED_OUT') window.sessionStorage.removeItem('career-os-admin-access')
          dispatch(sessionChanged(session?.user ?? null))
          if (event === 'PASSWORD_RECOVERY') dispatch(passwordRecoveryStarted())
          if (event === 'SIGNED_OUT') dispatch(passwordRecoveryCleared())
        })
        subscription = authSubscription.data.subscription
      }
      dispatch(initializeAuth())
    })
    return () => {
      active = false
      subscription?.unsubscribe()
    }
  }, [dispatch])

  return null
}

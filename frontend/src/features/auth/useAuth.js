import { useEffect, useState } from 'react'
import { supabase } from '../../supabaseClient'

export function useAuth() {
  const [user, setUser] = useState(null)
  const [checking, setChecking] = useState(Boolean(supabase))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!supabase) return undefined
    let active = true
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (active) {
        setUser(session?.user ?? null)
        setChecking(false)
      }
    }).catch(() => {
      if (active) setChecking(false)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setChecking(false)
    })
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const authenticate = async ({ mode, email, password }) => {
    if (!supabase) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (mode === 'signup') {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(), password,
          options: { emailRedirectTo: window.location.origin },
        })
        if (authError) throw authError
        if (data.session) {
          setUser(data.session.user)
          setNotice('Your account is ready. Welcome to Career OS.')
        } else {
          setNotice('Check ' + email.trim() + ' for a confirmation link to finish creating your account.')
        }
      } else {
        const { data, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (authError) throw authError
        setUser(data.user)
        setNotice('You’re signed in. Welcome back.')
      }
    } catch (authError) {
      setError(authError.message || 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const signOut = async () => {
    if (!supabase) return
    setBusy(true)
    setError('')
    try {
      const { error: authError } = await supabase.auth.signOut()
      if (authError) throw authError
      setUser(null)
      setNotice('You’ve been signed out.')
    } catch (authError) {
      setError(authError.message || 'Could not sign out. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const clearMessages = () => { setError(''); setNotice('') }
  return { user, checking, busy, error, notice, authenticate, signOut, clearMessages }
}

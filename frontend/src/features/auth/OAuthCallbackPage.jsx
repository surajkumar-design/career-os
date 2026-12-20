import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { adminService } from '../admin/adminService'
import { clearOAuthReturnPath, takeOAuthReturnPath } from './oauth'
import { getRecoveryChallenge } from '../support/supportService'

export default function OAuthCallbackPage() {
  const navigate = useNavigate()

  useEffect(() => {
    let active = true
    const finish = async () => {
      const query = new URLSearchParams(window.location.search)
      const fragment = new URLSearchParams(window.location.hash.slice(1))
      if (query.has('error') || fragment.has('error')) {
        clearOAuthReturnPath()
        const restricted = query.get('error_code') === 'user_banned' || fragment.get('error_code') === 'user_banned'
        navigate('/auth', { replace: true, state: { authNotice: restricted
          ? 'This account cannot sign in right now. Contact support to request a review.'
          : 'Google sign-in was cancelled or could not be completed. Please try again.' } })
        return
      }

      let supabase
      try {
        supabase = (await import('../../supabaseClient')).supabase
        if (!supabase) throw new Error('Supabase is not configured.')
        const { data, error } = await supabase.auth.getSession()
        if (error) throw error
        if (!data.session?.user) throw new Error('No session was returned.')

        const isAdmin = await adminService.isAdminUser(data.session.user.id)
        if (!active) return
        if (isAdmin) {
          clearOAuthReturnPath()
          await supabase.auth.signOut({ scope: 'local' })
          navigate('/auth', { replace: true, state: { authNotice: 'No user found.' } })
          return
        }
        if (getRecoveryChallenge()) {
          clearOAuthReturnPath()
          navigate('/account-recovery', { replace: true })
        } else {
          navigate(takeOAuthReturnPath(), { replace: true })
        }
      } catch (error) {
        if (active) {
          clearOAuthReturnPath()
          if (supabase) await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
          navigate('/auth', { replace: true, state: { authNotice: error?.code === 'user_banned'
            ? 'This account cannot sign in right now. Contact support to request a review.'
            : 'Could not complete Google sign-in. Please try again.' } })
        }
      }
    }
    finish()
    return () => { active = false }
  }, [navigate])

  return <main className="loading-screen"><div><p>Completing sign-in…</p><Link to="/auth">Return to sign in</Link></div></main>
}

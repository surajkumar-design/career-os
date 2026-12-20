import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { adminService } from '../admin/adminService'
import { clearOAuthReturnPath, takeOAuthReturnPath } from './oauth'

export default function OAuthCallbackPage() {
  const navigate = useNavigate()

  useEffect(() => {
    let active = true
    const finish = async () => {
      const query = new URLSearchParams(window.location.search)
      const fragment = new URLSearchParams(window.location.hash.slice(1))
      if (query.has('error') || fragment.has('error')) {
        clearOAuthReturnPath()
        navigate('/auth', { replace: true, state: { authNotice: 'Google sign-in was cancelled or could not be completed. Please try again.' } })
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
        navigate(takeOAuthReturnPath(), { replace: true })
      } catch {
        if (active) {
          clearOAuthReturnPath()
          if (supabase) await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
          navigate('/auth', { replace: true, state: { authNotice: 'Could not complete Google sign-in. Please try again.' } })
        }
      }
    }
    finish()
    return () => { active = false }
  }, [navigate])

  return <main className="loading-screen"><div><p>Completing sign-in…</p><Link to="/auth">Return to sign in</Link></div></main>
}

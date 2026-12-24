import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { useSelector } from 'react-redux'
import { useAuth } from './features/auth/useAuth'
import { useApplications } from './features/applications/useApplications'
import { adminService } from './features/admin/adminService'
import { adminSupabase } from './features/admin/adminSupabaseClient'
import { accountWarnings } from './features/support/supportService'
import './styles/shared.css'

const AuthPage = lazy(() => import('./features/auth/AuthPage'))
const OAuthCallbackPage = lazy(() => import('./features/auth/OAuthCallbackPage'))
const ForgotPasswordPage = lazy(() => import('./features/auth/RecoveryPages').then((module) => ({ default: module.ForgotPasswordPage })))
const ResetPasswordPage = lazy(() => import('./features/auth/RecoveryPages').then((module) => ({ default: module.ResetPasswordPage })))
const SettingsProvider = lazy(() => import('./features/settings/SettingsProvider'))
const CalendarCallback = lazy(() => import('./features/schedule/CalendarCallback'))
const ApplicationActivity = lazy(() => import('./features/applications/ApplicationActivity'))
const Workspace = lazy(() => import('./features/dashboard/Workspace'))
const ApplicationsPage = lazy(() => import('./features/applications/ApplicationsPage'))
const AdminPage = lazy(() => import('./features/admin/AdminPage'))
const AdminLoginPage = lazy(() => import('./features/admin/AdminLoginPage'))
const MatchView = lazy(() => import('./features/match/MatchView'))
const PreparationView = lazy(() => import('./features/applications/PreparationView'))
const MockInterviewView = lazy(() => import('./features/interviews/MockInterviewView'))
const SupportPage = lazy(() => import('./features/support/SupportPage'))
const AccountRecoveryPage = lazy(() => import('./features/support/AccountRecoveryPage'))

function RouteLoading() {
  return <main className="loading-screen"><span className="loading-mark">C</span><span>Loading Career OS…</span></main>
}

function ProtectedRoute() {
  const auth = useAuth()
  const { user, checking, busy } = auth
  const location = useLocation()
  const navigate = useNavigate()
  const userId = user?.id
  const [role, setRole] = useState({ userId: null, status: 'checking', accountState: 'active' })
  const [warnings, setWarnings] = useState([])

  useEffect(() => {
    let active = true
    if (!userId) {
      return () => { active = false }
    }
    Promise.all([adminService.isAdminUser(userId), import('./supabaseClient').then(({ supabase }) => supabase.rpc('my_account_state'))])
      .then(([isAdmin, account]) => {
        if (account.error) throw account.error
        if (active) setRole({ userId, status: isAdmin ? 'admin' : 'user', accountState: account.data || 'active' })
      })
      .catch(() => { if (active) setRole({ userId, status: 'error' }) })
    import('./supabaseClient').then(({ supabase }) => supabase.auth.getSession())
      .then(({ data }) => data.session?.access_token ? accountWarnings(data.session.access_token) : [])
      .then((rows) => { if (active) setWarnings(rows || []) })
      .catch(() => {})
    return () => { active = false }
  }, [userId])

  const roleStatus = role.userId === userId ? role.status : 'checking'

  if (checking) return <RouteLoading />
  if (!user) return <Navigate to="/auth" replace state={{ from: location }} />
  if (busy) return <RouteLoading />
  if (roleStatus === 'checking') return <RouteLoading />
  if (roleStatus === 'admin') {
    return <main className="loading-screen"><div><h1>No user found</h1><p>This account is reserved for the admin portal.</p><button className="primary-button" type="button" onClick={() => auth.signOut().then(() => navigate('/auth', { replace: true, state: { authNotice: 'No user found' } }))}>Return to user sign in</button></div></main>
  }
  if (roleStatus === 'error') return <main className="loading-screen"><div role="alert">Could not verify account access with the API. Check the backend connection and admin configuration, then refresh.</div></main>
  if (role.accountState === 'locked' || role.accountState === 'banned') {
    return <main className="loading-screen"><div className="account-restricted" role="alert">
      <h1>Account {role.accountState}</h1>
      <p>{role.accountState === 'locked' ? 'Access is temporarily paused while this account is reviewed.' : 'This account cannot use Career OS. You can ask us to review the decision.'}</p>
      <Link className="primary-button" to="/support">Contact support</Link>
      {role.accountState === 'locked' && <Link className="secondary-button" to="/account-recovery">Recover with email</Link>}
      <button className="secondary-button" type="button" onClick={() => auth.signOut()}>Sign out</button>
    </div></main>
  }
  return <SettingsProvider key={userId} user={user}>{warnings.length > 0 && <div className="account-warning" role="status"><strong>Account warning</strong><p>{warnings[0].reason}</p><Link to="/support">Contact support if you think this is incorrect.</Link></div>}<Outlet /></SettingsProvider>
}

function AdminProtectedRoute() {
  const [adminUser, setAdminUser] = useState(null)
  const [status, setStatus] = useState(adminSupabase ? 'checking' : 'error')

  useEffect(() => {
    if (!adminSupabase) {
      return undefined
    }
    let active = true
    const { data: authListener } = adminSupabase.auth.onAuthStateChange((_event, session) => {
      if (active) setAdminUser(session?.user ?? null)
    })
    adminSupabase.auth.getSession().then(({ data, error }) => {
      if (active) {
        setAdminUser(data.session?.user ?? null)
        setStatus(error ? 'error' : 'ready')
      }
    })
    return () => {
      active = false
      authListener.subscription.unsubscribe()
    }
  }, [])

  if (status === 'checking') return <RouteLoading />
  if (status === 'error') return <main className="loading-screen"><div role="alert">Could not check the administrator session. Please refresh and sign in again.</div></main>
  const authorizedUserId = window.sessionStorage.getItem('career-os-admin-access')
  if (!adminUser || authorizedUserId !== adminUser.id) return <Navigate to="/admin/login" replace />
  return <AdminPage adminUser={adminUser} />
}

function PublicRoute() {
  const auth = useAuth()
  const location = useLocation()
  const { user, checking, busy } = auth
  if (checking || (user && busy)) return <RouteLoading />
  if (user) return <Navigate to={location.state?.from?.pathname ?? '/dashboard'} replace />
  return <AuthPage auth={auth} />
}

function PasswordResetRoute() {
  const auth = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const handleInvalidLink = useCallback(() => {
    navigate('/auth', { replace: true, state: { authNotice: 'This password reset link has expired or is invalid. Sign in or request a new reset link.' } })
  }, [navigate])
  const query = new URLSearchParams(location.search)
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''))
  const errorCode = query.get('error_code') || hash.get('error_code')
  const hasRecoveryCallback = query.has('code') || hash.get('type') === 'recovery' || hash.has('access_token')
  const linkExpired = ['otp_expired', 'access_denied', 'invalid_token'].includes(errorCode)

  if (linkExpired) {
    return <Navigate to="/auth" replace state={{ authNotice: 'This password reset link has expired or is invalid. Sign in or request a new reset link.' }} />
  }

  if (auth.recoveryStatus !== 'active' && !hasRecoveryCallback) {
    return <Navigate to="/auth" replace state={{ authNotice: 'This password reset link has expired or is invalid. Sign in or request a new reset link.' }} />
  }

  return <ResetPasswordPage auth={auth} waiting={auth.recoveryStatus !== 'active'} onInvalidLink={handleInvalidLink} />
}

function HomeRoute() {
  const { user, checking } = useAuth()
  if (checking) return <RouteLoading />
  return <Navigate to={user ? '/dashboard' : '/auth'} replace />
}

function ApplicationRoute() {
  const { applicationId } = useParams()
  const user = useSelector((state) => state.auth.user)
  const { applications, loading, error } = useApplications(user?.id)
  const application = applications.find((item) => item.id === applicationId)

  if (loading) return <RouteLoading />
  if (error) {
    return <main className="loading-screen"><div role="alert">{error}<br /><Link to="/applications">Return to applications</Link></div></main>
  }
  if (!application) return <Navigate to="/applications" replace />
  return <Outlet context={application} />
}

function ApplicationsRoute() {
  return <ApplicationsPage auth={useAuth()} user={useSelector((state) => state.auth.user)} />
}

function ForgotPasswordRoute() {
  return <ForgotPasswordPage auth={useAuth()} />
}

function MatchRoute() {
  const application = useOutletContext()
  return <MatchView application={application} />
}

function PreparationRoute() {
  const application = useOutletContext()
  return <PreparationView application={application} />
}

function InterviewRoute() {
  const application = useOutletContext()
  return <MockInterviewView application={application} />
}

function ActivityRoute({ feedback = false }) {
  const application = useOutletContext()
  return <ApplicationActivity key={application.id} application={application} feedback={feedback} />
}

export default function App() {
  const user = useSelector((state) => state.auth.user)
  const recoveryStatus = useSelector((state) => state.auth.recoveryStatus)
  const location = useLocation()

  if (recoveryStatus === 'active' && location.pathname !== '/reset-password') {
    return <Navigate to="/reset-password" replace />
  }

  return (
    <Suspense fallback={<RouteLoading />}>
      <Routes>
        <Route path="/" element={<HomeRoute />} />
        <Route path="/auth" element={<PublicRoute />} />
        <Route path="/auth/callback" element={<OAuthCallbackPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordRoute />} />
        <Route path="/reset-password" element={<PasswordResetRoute />} />
        <Route path="/support" element={<SupportPage user={user} />} />
        <Route path="/account-recovery" element={<AccountRecoveryPage />} />
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route path="/admin" element={<AdminProtectedRoute />} />
        <Route element={<ProtectedRoute />}>
          <Route path="/calendar/callback" element={<CalendarCallback user={user} />} />
          {['dashboard', 'schedule', 'preparation', 'applications', 'resumes', 'analyzer', 'interviews', 'reminders', 'notifications', 'settings'].map(path =>
            <Route key={path} path={path} element={<Workspace key={user?.id} user={user} section={path}>
              {path === 'applications' && <ApplicationsRoute />}
            </Workspace>} />)}
          <Route path="/applications/:applicationId" element={<ApplicationRoute />}>
            <Route index element={<Navigate to="match" replace />} />
            <Route path="match" element={<MatchRoute />} />
            <Route path="preparation" element={<PreparationRoute />} />
            <Route path="timeline" element={<ActivityRoute />} />
            <Route path="feedback" element={<ActivityRoute feedback />} />
            <Route path="interview" element={<InterviewRoute />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to={user ? '/dashboard' : '/auth'} replace />} />
      </Routes>
    </Suspense>
  )
}

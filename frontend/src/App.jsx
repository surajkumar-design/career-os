import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { useSelector } from 'react-redux'
import { useAuth } from './features/auth/useAuth'
import { useApplications } from './features/applications/useApplications'
import { adminService } from './features/admin/adminService'
import './styles/shared.css'

const AuthPage = lazy(() => import('./features/auth/AuthPage'))
const ForgotPasswordPage = lazy(() => import('./features/auth/RecoveryPages').then((module) => ({ default: module.ForgotPasswordPage })))
const ResetPasswordPage = lazy(() => import('./features/auth/RecoveryPages').then((module) => ({ default: module.ResetPasswordPage })))
const ApplicationsPage = lazy(() => import('./features/applications/ApplicationsPage'))
const AdminPage = lazy(() => import('./features/admin/AdminPage'))
const AdminLoginPage = lazy(() => import('./features/admin/AdminLoginPage'))
const MatchView = lazy(() => import('./features/match/MatchView'))
const PreparationView = lazy(() => import('./features/applications/PreparationView'))
const MockInterviewView = lazy(() => import('./features/interviews/MockInterviewView'))

function RouteLoading() {
  return <main className="loading-screen"><span className="loading-mark">C</span><span>Loading Career OS…</span></main>
}

function ProtectedRoute() {
  const { user, checking } = useAuth()
  const location = useLocation()
  const userId = user?.id
  const [role, setRole] = useState({ userId: null, status: 'checking' })

  useEffect(() => {
    let active = true
    if (!userId) {
      setRole({ userId: null, status: 'checking' })
      return () => { active = false }
    }
    setRole({ userId, status: 'checking' })
    adminService.isAdminUser(userId)
      .then((isAdmin) => { if (active) setRole({ userId, status: isAdmin ? 'admin' : 'user' }) })
      .catch(() => { if (active) setRole({ userId, status: 'error' }) })
    return () => { active = false }
  }, [userId])

  const roleStatus = role.userId === userId ? role.status : 'checking'

  if (checking) return <RouteLoading />
  if (!user) return <Navigate to="/auth" replace state={{ from: location }} />
  if (roleStatus === 'checking') return <RouteLoading />
  if (roleStatus === 'admin') return <Navigate to="/admin" replace />
  if (roleStatus === 'error') return <main className="loading-screen"><div role="alert">Could not verify account access with the API. Check the backend connection and admin configuration, then refresh.</div></main>
  return <Outlet />
}

function AdminProtectedRoute() {
  const { user, checking } = useAuth()
  if (checking) return <RouteLoading />
  const authorizedUserId = window.sessionStorage.getItem('career-os-admin-access')
  if (!user || authorizedUserId !== user.id) return <Navigate to="/admin/login" replace />
  return <AdminPage />
}

function PublicRoute() {
  const auth = useAuth()
  const location = useLocation()
  const { user, checking } = auth
  if (checking) return <RouteLoading />
  if (user) return <Navigate to={location.state?.from?.pathname ?? '/applications'} replace />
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
  return <Navigate to={user ? '/applications' : '/auth'} replace />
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
        <Route path="/forgot-password" element={<ForgotPasswordRoute />} />
        <Route path="/reset-password" element={<PasswordResetRoute />} />
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route path="/admin" element={<AdminProtectedRoute />} />
        <Route element={<ProtectedRoute />}>
          <Route path="/applications" element={<ApplicationsRoute />} />
          <Route path="/applications/:applicationId" element={<ApplicationRoute />}>
            <Route index element={<Navigate to="match" replace />} />
            <Route path="match" element={<MatchRoute />} />
            <Route path="preparation" element={<PreparationRoute />} />
            <Route path="interview" element={<InterviewRoute />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to={user ? '/applications' : '/auth'} replace />} />
      </Routes>
    </Suspense>
  )
}

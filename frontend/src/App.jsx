import { useState } from 'react'
import { useAuth } from './features/auth/useAuth'
import AuthPage from './features/auth/AuthPage'
import ApplicationsPage from './features/applications/ApplicationsPage'
import MatchView from './features/match/MatchView'
import './styles/shared.css'

export default function App() {
  const auth = useAuth()
  const [selected, setSelected] = useState(null)

  if (auth.checking) {
    return <main className="loading-screen"><span className="loading-mark">C</span><span>Opening your Career OS…</span></main>
  }

  if (!auth.user) return <AuthPage auth={auth} />
  if (selected?.userId === auth.user.id) {
    return <MatchView key={selected.application.id} application={selected.application} onBack={() => setSelected(null)} />
  }
  return <ApplicationsPage user={auth.user} auth={auth} onMatch={(application) => setSelected({ userId: auth.user.id, application })} />
}

import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { finishConnection } from './calendar'

export default function CalendarCallback({ user }) {
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const exchange = useRef(null)
  useEffect(() => {
    let current = true
    exchange.current ??= finishConnection(user.id)
    exchange.current.then(() => {
      if (current) navigate('/schedule', { replace: true })
    }).catch(problem => { if (current) setError(problem.message) })
    return () => { current = false }
  }, [user.id, navigate])
  return <main className="loading-screen">{error ? <div role="alert">{error} <Link to="/settings?tab=connected">Connected apps</Link></div> : 'Connecting Google Calendar...'}</main>
}

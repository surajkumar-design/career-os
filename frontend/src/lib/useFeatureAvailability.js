import { useEffect, useState } from 'react'

const apiUrl = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')

export function useFeatureAvailability() {
  const [status, setStatus] = useState(null)

  useEffect(() => {
    let active = true
    fetch(`${apiUrl}/api/features/status`)
      .then((response) => response.ok ? response.json() : null)
      .then((result) => { if (active && result) setStatus(result) })
      .catch(() => { /* The feature request will show its own API error if needed. */ })
    return () => { active = false }
  }, [])

  return (feature) => Boolean(status?.maintenance || status?.features?.[feature] === false)
}

import { useEffect, useState } from 'react'
import { supabase } from '../../supabaseClient'

export function useAllowance() {
  const [usage, setUsage] = useState(null)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    let active = true
    let timer
    async function load() {
      try {
        const { data, error } = await supabase.rpc('my_ai_allowance')
        if (!active) return
        if (error || !data) throw new Error()
        setUsage(data)
        const remaining = Date.parse(data.reset_at) - Date.now()
        timer = setTimeout(load, Math.max(5000, remaining + 1000))
      } catch {
        if (active) setUsage(false)
      }
    }
    const refresh = () => setReload(n => n + 1)
    load()
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      clearTimeout(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [reload])
  return { usage, refresh: () => setReload(n => n + 1) }
}

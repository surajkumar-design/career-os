import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../supabaseClient'
import { Preferences, defaults } from './preferences'

export default function SettingsProvider({ user, children }) {
  const [settings, setSettings] = useState(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [saving, setSaving] = useState(false)
  const pending = useRef(false)
  const userId = user.id
  const [initial] = useState(() => defaults(user))

  useEffect(() => {
    let active = true
    async function load() {
      const { data, error } = await supabase.from('user_settings').select('*').eq('user_id', userId).maybeSingle()
      if (!active) return
      if (error) throw error
      setSettings({ ...initial, ...data, display_name: data?.display_name ?? initial.display_name })
      setFailed(false)
    }
    load().catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [userId, initial, attempt])

  async function saveSettings(changes) {
    if (pending.current || failed) throw new Error('Settings are unavailable. Try again.')
    pending.current = true
    setSaving(true)
    try {
      const first = settings.user_id ? {} : initial
      const { data, error } = await supabase.from('user_settings')
        .upsert({ ...first, ...changes, user_id: userId }, { onConflict: 'user_id', defaultToNull: false })
        .select('*').single()
      if (error) throw new Error('Could not save settings. Check your connection and try again.')
      setSettings(data)
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  if (!settings && !failed) return <main className="loading-screen" role="status">Loading workspace...</main>
  return <Preferences.Provider value={{ settings: settings ?? initial, saving, saveSettings, failed }}>
    {failed && <div role="alert" className="account-warning">Could not load settings. Using defaults.
      <button onClick={() => setAttempt(n => n + 1)}>Retry</button></div>}
    {children}
  </Preferences.Provider>
}

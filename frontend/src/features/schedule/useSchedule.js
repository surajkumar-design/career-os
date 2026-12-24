import { useCallback, useEffect, useRef, useState } from 'react'
import { useDispatch } from 'react-redux'
import { supabase } from '../../supabaseClient'
import { interviewScheduled } from '../applications/applicationsSlice'
import { calendar, connect } from './calendar'

export async function allRows(table, order, ascending = true) {
  const rows = []
  while (true) {
    const { data, error, count } = await supabase.from(table).select('*', { count: 'exact' })
      .order(order, { ascending }).order('id').range(rows.length, rows.length + 499)
    if (error) throw new Error('Could not load ' + table.replaceAll('_', ' ') + '.')
    rows.push(...data)
    if (!data.length || rows.length >= count) return rows
  }
}

export function useSchedule(userId) {
  const dispatch = useDispatch()
  const [events, setEvents] = useState([])
  const [suggestions, setSuggestions] = useState([])
  const [link, setLink] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const locked = useRef(false)
  const [now, setNow] = useState(Date.now)

  const run = useCallback(async operation => {
    if (locked.current) return false
    locked.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await operation()
      return true
    } catch (problem) {
      setError(problem.message || 'Could not update your schedule.')
      return false
    } finally {
      locked.current = false
      setLoading(false)
      setBusy(false)
    }
  }, [])

  const refresh = useCallback(() => run(async () => {
    setEvents(await allRows('scheduled_interviews', 'starts_at'))
    setLoading(false)
    const status = await calendar('status')
    setLink(status)
    if (!status.connected || status.reconnect || !status.configured) {
      setSuggestions([])
      return
    }
    const result = await calendar('sync')
    setSuggestions(result.suggestions)
    setLink({ ...status, synced_at: result.synced_at })
    if (result.changed) setEvents(await allRows('scheduled_interviews', 'starts_at'))
  }), [run])

  useEffect(() => {
    const initial = setTimeout(refresh, 0)
    const clock = setInterval(() => setNow(Date.now()), 30000)
    const poll = setInterval(() => { if (!document.hidden) refresh() }, 300000)
    return () => { clearTimeout(initial); clearInterval(clock); clearInterval(poll) }
  }, [refresh])

  const save = (record, id) => run(async () => {
    const table = supabase.from('scheduled_interviews')
    const query = id ? table.update(record).eq('id', id) : table.insert(record)
    const { data, error } = await query.select().single()
    if (error) throw new Error(error.code === '23505' ? 'Already imported. Refresh your schedule.' : 'Could not save this interview. Check the details and retry.')
    if (!id && record.mark_interviewing) dispatch(interviewScheduled(record.application_id))
    setEvents(rows => [...rows.filter(row => row.id !== data.id), data].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)))
    setSuggestions(items => items.filter(item => item.google_event !== data.google_event))
    setNotice('Interview saved in Career OS.')
  })

  const ignore = item => run(async () => {
    const { error } = await supabase.from('ignored_invitations').upsert({ user_id: userId, google_event: item.google_event })
    if (error) throw new Error('Could not ignore this invitation.')
    setSuggestions(items => items.filter(row => row.google_event !== item.google_event))
  })

  const disconnect = () => run(async () => {
    const { revoked } = await calendar('disconnect')
    setLink({ configured: link.configured, connected: false })
    setSuggestions([])
    setNotice(revoked ? 'Calendar disconnected. Saved interviews remain.' : 'Disconnected locally. Remove access from your Google Account to finish revoking permission.')
  })
  return { events, suggestions, link, busy, loading, error, notice, refresh, save, ignore, disconnect, now,
    connect: () => run(() => connect(userId)) }
}

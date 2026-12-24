import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../supabaseClient'
import { allRows } from '../schedule/useSchedule'
import { readLocal, writeLocal } from './storage'

export function useCloudList(table, key, order) {
  const [items, setItems] = useState([])
  const [legacy, setLegacy] = useState(() => readLocal(key, []))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)
  const sequence = useRef(0)
  const refresh = useCallback(async () => {
    const id = ++sequence.current
    try {
      const data = await allRows(table, order, false)
      if (id === sequence.current) { setItems(data); setError('') }
    } catch (problem) {
      if (id === sequence.current) setError(problem.message)
    } finally {
      if (id === sequence.current) setBusy(false)
    }
  }, [order, table])
  useEffect(() => {
    const initial = setTimeout(refresh, 0)
    window.addEventListener('focus', refresh)
    return () => { clearTimeout(initial); window.removeEventListener('focus', refresh) }
  }, [refresh])

  async function change(query) {
    setBusy(true)
    try {
      const { error } = await query
      if (error) throw error
      await refresh()
      return true
    } catch {
      setError('Could not save changes. Please retry.')
      setBusy(false)
      return false
    }
  }
  async function importLocal() {
    if (await change(supabase.from(table).upsert(legacy, { ignoreDuplicates: true }))) {
      writeLocal(key, [])
      setLegacy([])
    }
  }
  return { items, error, busy, importLocal, localCount: legacy.length,
    create: item => change(supabase.from(table).insert(item)),
    remove: id => change(supabase.from(table).delete().eq('id', id)),
    toggle: item => change(supabase.from(table).update({ done: !item.done }).eq('id', item.id)),
  }
}

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../supabaseClient'

export function useNotificationReads(userId, keys) {
  const [read, setRead] = useState(new Set())
  const [pending, setPending] = useState(new Set())
  const [error, setError] = useState('')
  const signature = JSON.stringify(keys)
  useEffect(() => {
    let active = true
    async function load() {
      const ids = JSON.parse(signature)
      const receipts = []
      for (let i = 0; i < ids.length; i += 50) {
        const result = await supabase.from('notification_reads').select('alert_key')
          .eq('user_id', userId).in('alert_key', ids.slice(i, i + 50))
        if (!active) return
        if (result.error) {
          setError('Could not load read status. Refresh to try again.')
          return
        }
        receipts.push(...result.data.map(row => row.alert_key))
      }
      setRead(previous => new Set([...previous, ...receipts]))
      setError('')
    }
    if (signature === '[]') return
    load()
    window.addEventListener('focus', load)
    return () => { active = false; window.removeEventListener('focus', load) }
  }, [signature, userId])

  const mark = useCallback(async ids => {
    if (!ids.length) return
    setPending(previous => new Set([...previous, ...ids]))
    const { error } = await supabase.from('notification_reads').upsert(
      ids.map(alert_key => ({ user_id: userId, alert_key })), { ignoreDuplicates: true })
    if (error) setError('Could not save read status. Use Mark all as read to retry.')
    else {
      setRead(previous => new Set([...previous, ...ids]))
      setError('')
    }
    setPending(previous => new Set([...previous].filter(id => !ids.includes(id))))
  }, [userId])

  const unread = keys.filter(id => !read.has(id) && !pending.has(id))
  return { error, unread, mark }
}

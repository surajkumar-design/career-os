import test from 'node:test'
import assert from 'node:assert/strict'
import { notificationItems, interviewKey } from '../src/features/dashboard/notificationKeys.js'

const notificationKeys = (...args) => notificationItems(...args).map(item => item.key)

const today = '2026-12-24'
const now = Date.parse(today + 'T10:00Z')
const interview = { id: 'a', starts_at: today + 'T11:00Z', reminder_half_hour: true }
const reminder = { id: 'b', date: today, done: false }

test('read receipts exclude seen items without completing follow-ups', () => {
  const items = [reminder, { id: 'c', date: '2027-01-01' }, { id: 'd', date: today, done: true }]
  const keys = notificationKeys([interview], items, today, now, true, null)
  assert.equal(keys.length, 2)
  const seen = new Set(keys.slice(0, 1))
  assert.equal(keys.filter(key => !seen.has(key)).length, 1)
  assert.equal(reminder.done, false)
  assert.deepEqual(notificationKeys([interview], items, today, now, false, null), [])
})

test('new reminder windows and rescheduled interviews get fresh receipts', () => {
  const first = interviewKey(interview, now)
  assert.notEqual(first, interviewKey(interview, now + 1800000))
  assert.equal(first, interviewKey({ ...interview, reminder_half_hour: false }, now + 1800000))
  assert.notEqual(first, interviewKey({ ...interview, starts_at: today + 'T12:00Z' }, now))
})

test('usage alert renews at the next allowance reset', () => {
  const keys = reset => notificationKeys([], [], today, now, false, reset)
  assert.notDeepEqual(keys('2026-12-25T00:00Z'), keys('2026-12-26T00:00Z'))
})

test('bell destinations use the same keys as the notification page', () => {
  const items = notificationItems([{ ...interview, application_id: 'job' }], [reminder], today, now, true, '2026-12-25T00:00Z')
  assert.deepEqual(items.map(item => item.to), ['/settings?tab=usage', '/schedule?job=job', '/reminders'])
  assert.equal(items[1].key, interviewKey(interview, now))
  assert.equal(items[2].key, 'followup-b-2026-12-24')
})

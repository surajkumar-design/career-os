import assert from 'node:assert/strict'
import test from 'node:test'
import { suggestedJob, joinUrl, isDue, localInput } from '../src/features/schedule/calendar.js'

test('suggestions only select unique company or company and role matches', () => {
  const jobs = [{ id: 1, company: 'Example', role: 'Designer' }, { id: 2, company: 'Example', role: 'Engineer' }]
  assert.equal(suggestedJob({ round: 'Example - Designer interview' }, jobs).id, 1)
  assert.equal(suggestedJob({ round: 'EXAMPLE: interview' }, jobs), null)
  assert.equal(suggestedJob({ round: 'Other interview' }, jobs), null)
})

test('join links require HTTPS and a visible destination', () => {
  assert.equal(joinUrl('javascript:alert(1)'), null)
  assert.equal(joinUrl('https://fake@example.com'), null)
  assert.equal(joinUrl('https://meet.google.com/example').hostname, 'meet.google.com')
})

test('local interview dates round trip, cancelled interviews have no alerts', () => {
  const row = { starts_at: '2027-04-01T10:00:00+05:30', status: 'scheduled', reminder_half_hour: true }
  const start = Date.parse(row.starts_at)
  assert.equal(Date.parse(localInput(row.starts_at)), start)
  assert.equal(isDue(row, start - 1800000), true)
  assert.equal(isDue(row, start - 1800001), false)
  assert.equal(isDue({ ...row, status: 'cancelled' }, start - 1000), false)
})

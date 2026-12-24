import test from 'node:test'
import assert from 'node:assert/strict'
import { prepSelection } from '../src/features/dashboard/prepSelection.js'

const jobs = [{ id: 'a' }, { id: 'b', status: 'interviewing' }]
const now = Date.parse('2026-12-24T10:00Z')
const round = (application_id, hour, status = 'scheduled') => ({
  application_id, status, starts_at: new Date(now + hour * 3600000).toISOString(),
  ends_at: new Date(now + (hour + 1) * 3600000).toISOString(),
})
const events = [round('b', 4), round('a', 1, 'cancelled'), round('a', -1), round('b', 2), round('a', 3)]

test('nearest active round selects its application and rounds in time order', () => {
  assert.deepEqual(prepSelection(jobs, events, now), { job: jobs[1], rounds: [events[3], events[0]] })
})
test('selected role excludes other applications, expired and cancelled rounds', () => {
  assert.deepEqual(prepSelection(jobs, events, now, 'a'), { job: jobs[0], rounds: [events[4]] })
  assert.equal(prepSelection(jobs, events, now, 'missing').job, undefined)
})
test('prioritize interviewing roles when no rounds are booked', () => {
  assert.equal(prepSelection(jobs, [], now).job, jobs[1])
})

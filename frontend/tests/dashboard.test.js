import assert from 'node:assert/strict'
import test from 'node:test'
import { summarize, trend } from '../src/features/dashboard/metrics.js'
import { applicationReturnPath } from '../src/features/auth/oauth.js'

test('submitted share excludes saved roles and handles no submissions', () => {
  assert.equal(summarize([]).share, null)
  const rows = ['saved', 'applied', 'interviewing', 'offer', 'rejected'].map(status => ({ status }))
  assert.equal(summarize(rows).share, 50)
  assert.equal(summarize(rows).counts.saved, 1)
})

test('charts use local date boundaries, ignore saved roles and cross year boundaries', () => {
  const now = new Date(2027, 0, 2, 12)
  const rows = [
    { status: 'saved', created_at: now },
    { status: 'applied', applied_at: '2026-12-31', created_at: now },
    { status: 'offer', created_at: now },
    { status: 'interviewing', applied_at: '2027-01-03' },
  ]
  assert.deepEqual(trend(rows, false, now).map(b => b.count), [0, 0, 0, 0, 1, 0, 1])
  assert.deepEqual(trend(rows, true, now).map(b => b.count), [0, 0, 0, 0, 1, 1])
})

test('auth returns to the dashboard by default and preserves protected deep links', () => {
  assert.equal(applicationReturnPath(null), '/dashboard')
  assert.equal(applicationReturnPath({ pathname: '/admin' }), '/dashboard')
  for (const pathname of ['/applications/role/match', '/reminders', '/interviews']) {
    assert.equal(applicationReturnPath({ pathname }), pathname)
  }
})

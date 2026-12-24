import test from 'node:test'
import assert from 'node:assert/strict'
import { appendText, checkScreenshots } from '../src/components/screenshotText.js'

test('append keeps existing text and screenshot order', () => {
  assert.equal(appendText(appendText('Existing', ' SQL '), 'React'), 'Existing\n\nSQL\n\nReact')
  assert.equal(appendText('', 'New listing'), 'New listing')
})
test('image formats, size and batch limits', () => {
  const file = { type: 'image/png', size: 200 }
  assert.equal(checkScreenshots([file]), '')
  assert.ok(checkScreenshots(Array(9).fill(file)))
  assert.ok(checkScreenshots([{ ...file, type: 'application/pdf' }]))
  assert.ok(checkScreenshots([{ ...file, size: 11000000 }]))
})

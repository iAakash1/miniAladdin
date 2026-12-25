/* A duration grows its unit with its size: ten hours is not 35,516 seconds. */
import { strict as assert } from 'node:assert'
import test from 'node:test'

import { format } from '../src/lib/quantity'

test('seconds stay seconds under a minute', () => {
  assert.deepEqual([format(12.34, 'seconds').text, format(12.34, 'seconds').unit], ['12.3', 's'])
  assert.deepEqual([format(0, 'seconds').text, format(0, 'seconds').unit], ['0.0', 's'])
})

test('a run past a minute reads in minutes, past an hour in hours', () => {
  assert.deepEqual([format(90, 'seconds').text, format(90, 'seconds').unit], ['1.5', 'min'])
  assert.deepEqual([format(35516.1, 'seconds').text, format(35516.1, 'seconds').unit], ['9.9', 'h'])
})

test('an explicit unit is the caller asking for that unit', () => {
  assert.deepEqual([format(35516.1, 'seconds', { unit: 's' }).text, format(35516.1, 'seconds', { unit: 's' }).unit], ['35516.1', 's'])
})

test('an absent duration is a dash, never zero', () => {
  assert.equal(format(null, 'seconds').text, '—')
})

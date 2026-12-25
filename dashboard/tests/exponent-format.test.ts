// Very large and very small spectral figures read in scientific form.
import { strict as assert } from 'node:assert'
import test from 'node:test'
import { format } from '../src/lib/quantity'

test('a huge condition number is written as a power of ten, not 21 digits', () => {
  assert.equal(format(506354742137402300, 'eigenvalue', { digits: 0, signed: false }).text, '5.06e+17')
})

test('an ordinary condition number keeps its plain digits', () => {
  assert.equal(format(265, 'eigenvalue', { digits: 0, signed: false }).text, '265')
})

test('a tiny eigenvalue still reads in scientific form with its sign', () => {
  assert.equal(format(-1.55e-15, 'eigenvalue').text, '-1.55e-15')
})

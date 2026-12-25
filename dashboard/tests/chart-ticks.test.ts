/* Axis labels carry the decimals the tick step needs, at every scale. */
import { strict as assert } from 'node:assert'
import test from 'node:test'

import { fmtTick } from '../src/components/system/charts'

test('labels near 100k keep the step’s decimals instead of repeating', () => {
  assert.deepEqual([99500, 100000, 100500].map((v) => fmtTick(v, 500)), ['99.5k', '100.0k', '100.5k'])
  assert.deepEqual([100000, 101000].map((v) => fmtTick(v, 1000)), ['100k', '101k'])
  assert.deepEqual([2_000_000, 2_500_000].map((v) => fmtTick(v, 500_000)), ['2.0M', '2.5M'])
})

test('ordinary steps keep their plain labels', () => {
  assert.deepEqual([20, 40, 60].map((v) => fmtTick(v, 20)), ['20', '40', '60'])
  assert.deepEqual([0.05, 0.1].map((v) => fmtTick(v, 0.05)), ['0.05', '0.10'])
  assert.equal(fmtTick(2.5, 2.5), '2.5')
})

test('a step too fine for six decimals is written as exponents', () => {
  assert.equal(fmtTick(3e-8, 1e-8), '3.0e-8')
})

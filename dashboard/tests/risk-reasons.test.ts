// Unreported risk measures that share a reason are said once.
import { strict as assert } from 'node:assert'
import test from 'node:test'
import { reasonGroups } from '../src/components/terminal/risk/RiskWorkbench'

const caveat = (id: string) => `NOT APPLICABLE — the input is a rank series, not returns. ${id} presupposes a return series.`
const metric = (id: string, extra = {}) => ({ value: null, method: id, caveat: caveat(id), ...extra })

test('measures with the same sentence share one row, and the name becomes Each', () => {
  const rows = reasonGroups([['sharpe', metric('sharpe')], ['sortino', metric('sortino')]] as never)
  assert.equal(rows.length, 1)
  assert.deepEqual(rows[0].labels, ['Sharpe', 'Sortino'])
  assert.match(rows[0].reason, /^Not applicable: the input is a rank series, not returns\. Each presupposes a return series\.$/)
})

test('a measure with its own reason keeps its own row and its own name', () => {
  const rows = reasonGroups([
    ['sharpe', metric('sharpe')],
    ['omega', { value: null, method: 'omega', caveat: 'too few observations' }],
  ] as never)
  assert.equal(rows.length, 2)
  assert.deepEqual(rows[1], { labels: ['Omega'], reason: 'too few observations' })
})

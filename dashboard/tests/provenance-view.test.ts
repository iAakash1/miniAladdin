/* The provenance page reads the registry entry for the version it draws, and
   names its stages, gates and evidence fields in plain words. */
import { strict as assert } from 'node:assert'
import test from 'node:test'

import {
  columnDigits, columnsOf, eligibleText, gatesOf, kindLabel, pickEntry, planFields, recorded, stageName, tidyDigits,
  type RegistryEntry,
} from '../src/lib/provenance'
import { format } from '../src/lib/quantity'

const entry = (version: string, dataset: string, extra: Partial<RegistryEntry> = {}): RegistryEntry => ({
  model_id: 'gradient_boosting', label: 'fwd_rank_21', version, dataset_version: dataset, ...extra,
})

test('the gates come from the newest version trained on the chain’s dataset', () => {
  const entries = [
    entry('1.0', 'ds-old', { status: 'retired' }),
    entry('2.0', 'ds-old'),
    entry('3.0', 'ds-new'),
    entry('4.0', 'ds-new'),
    { ...entry('9.0', 'ds-new'), label: 'fwd_ret_21' },
  ]
  assert.equal(pickEntry(entries, 'gradient_boosting', 'fwd_rank_21', 'ds-new')?.version, '4.0')
  // No dataset match: the newest version of the pair, never the first listed.
  assert.equal(pickEntry(entries, 'gradient_boosting', 'fwd_rank_21', 'ds-other')?.version, '4.0')
  assert.equal(pickEntry(entries, 'gradient_boosting', 'fwd_rank_21', null)?.version, '4.0')
  // Versions compare as numbers: 10.0 is newer than 9.0.
  assert.equal(pickEntry([entry('9.0', 'd'), entry('10.0', 'd')], 'gradient_boosting', 'fwd_rank_21', 'd')?.version, '10.0')
  assert.equal(pickEntry(entries, 'ridge', 'fwd_rank_21', 'ds-new'), null)
})

test('a measured miss is listed before a gate nobody measured, and a false counts as measured', () => {
  const gates = gatesOf(entry('3.0', 'd', {
    candidate_thresholds_not_met: { ic_t_stat: 0.4, beat_best_baseline: false },
    thresholds_not_met: { holdout_net_sharpe: 'not recorded', cost_share_of_gross: 'not recorded' },
  }))
  assert.deepEqual(gates.map((g) => [g.name, g.on, g.measured]), [
    ['IC t-stat', 'Validation', true],
    ['Beats the best baseline', 'Validation', true],
    ['Holdout net Sharpe', 'Holdout', false],
    ['Cost share of gross', 'Holdout', false],
  ])
  assert.equal(gates[1].value, false)
  assert.equal(gates[2].value, null)
  assert.deepEqual(gates.map((g) => g.bar), ['|t| ≥ 2', 'Yes', '≥ 0', '≤ 0.75'])
})

test('stages and stage kinds read as words', () => {
  assert.equal(stageName('point_in_time_returns'), 'Point-in-time returns')
  assert.equal(stageName('attribution'), 'Factor attribution')
  assert.equal(stageName('new_stage'), 'New stage')
  assert.equal(kindLabel('MODEL_PREDICTED'), 'Model output')
  assert.equal(kindLabel('OBSERVED'), 'Observed')
})

test('the two ends of a range share one row, in either order', () => {
  assert.deepEqual(planFields(['dataset_id', 'max_date', 'min_date', 'rows']).map((f) => [f.label, f.end ?? null]), [
    ['Dataset', null],
    ['Dates', 'max_date'],
    ['Rows', null],
  ])
  assert.deepEqual(
    planFields(['index', 'train_start', 'train_end', 'purge_end', 'validation_start', 'validation_end']).map((f) => f.label),
    ['Fold', 'Training', 'Purge ends', 'Validation'],
  )
  // A lone end is not a range.
  assert.deepEqual(planFields(['purge_end']).map((f) => [f.label, f.end ?? null]), [['Purge ends', null]])
})

test('a list of records keeps the columns most rows carry', () => {
  const rows = [
    { check: 'a', passed: true, detail: 'x' },
    { check: 'b', passed: true, detail: 'y', exits: 4 },
    { check: 'c', passed: true, detail: 'z' },
  ]
  assert.deepEqual(columnsOf(rows).map((c) => c.key), ['check', 'passed', 'detail'])
})

test('figures carry the decimals they need, and a column lines them up', () => {
  assert.equal(tidyDigits(0.1), 1)
  assert.equal(tidyDigits(0.0025), 4)
  assert.equal(tidyDigits(50.4), 1)
  assert.equal(tidyDigits(24.3149), 2)
  assert.equal(tidyDigits(3), 0)
  assert.equal(columnDigits([-0.077, 0.24, -0.35, -1.428]), 3)
  assert.equal(columnDigits([21, 5, 26]), undefined)
  assert.equal(columnDigits(['a', null]), undefined)
})

test('a t-stat gate holds |t|, so it prints without a sign', () => {
  const [t] = gatesOf(entry('4.0', 'd', { candidate_thresholds_not_met: { ic_t_stat: 0.362 } }))
  assert.equal(t.absolute, true)
  assert.equal(format(t.value as number, t.kind, { signed: t.absolute ? false : undefined }).text, '0.36')
  const [sharpe] = gatesOf(entry('4.0', 'd', { candidate_thresholds_not_met: { net_sharpe: -0.2 } }))
  assert.equal(sharpe.absolute, false)
})

test('empty evidence is not recorded evidence', () => {
  assert.equal(recorded({}), false)
  assert.equal(recorded([]), false)
  assert.equal(recorded(null), false)
  assert.equal(recorded({ alpha_t_stat: 1.2 }), true)
  assert.equal(recorded([{ dataset_id: 'prices' }]), true)
})

test('eligible statuses read as what the next step may do', () => {
  assert.equal(eligibleText(['validated']), 'can be marked validated')
  assert.equal(eligibleText(['production_candidate']), 'can be made a production candidate')
  assert.equal(eligibleText([]), null)
})

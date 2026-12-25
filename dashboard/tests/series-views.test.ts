// The series endpoint nests its two views; each reader takes its own one.
import { strict as assert } from 'node:assert'
import test from 'node:test'
import { curveView, foldView } from '../src/lib/research/series'

const refusal = { status: 'EMPTY', message: 'No prediction series was stored.', reason: 'NO_ARTIFACT' }

test('a refusal is read as it is by both views', () => {
  assert.deepEqual(curveView(refusal), refusal)
  assert.deepEqual(foldView(refusal), refusal)
})

test('the spread curve is lifted out of the answer and marked available', () => {
  const view = curveView({
    status: 'AVAILABLE', experiment_id: 'EXP-006', model_id: 'm',
    spread_curve: { status: 'ok', periods: [{ date: '2024-01-05' }] },
  }) as { status: string; experiment_id: string; periods: unknown[] }
  assert.equal(view.status, 'AVAILABLE')
  assert.equal(view.experiment_id, 'EXP-006')
  assert.equal(view.periods.length, 1)
})

test('a stored series that made no curve says so instead of failing', () => {
  const view = curveView({
    status: 'AVAILABLE', experiment_id: 'EXP-006', model_id: 'm',
    spread_curve: { status: 'unavailable', detail: 'too few rebalance dates' },
  }) as { status: string; reason: string; detail: { note: string } }
  assert.equal(view.status, 'INSUFFICIENT_DATA')
  assert.equal(view.reason, 'INSUFFICIENT_SERIES')
  assert.equal(view.detail.note, 'too few rebalance dates')
})

test('the fold view is the nested fold payload', () => {
  const view = foldView({
    status: 'AVAILABLE',
    folds: { status: 'ok', folds: [{ fold: 1 }], ic_by_date: [] },
  }) as { status: string; folds: unknown[] }
  assert.equal(view.status, 'ok')
  assert.equal(view.folds.length, 1)
})

test('an unavailable fold view keeps its reason', () => {
  const view = foldView({ status: 'AVAILABLE', folds: { status: 'unavailable', detail: 'no predictions for m' } }) as { status: string; detail: string }
  assert.equal(view.status, 'unavailable')
  assert.equal(view.detail, 'no predictions for m')
})

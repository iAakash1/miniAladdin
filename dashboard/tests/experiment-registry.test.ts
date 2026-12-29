import { test } from 'node:test'
import assert from 'node:assert/strict'

import { studyResult, studySummary } from '../src/components/terminal/experiments/ExperimentRegistry'
import { resultLabel, type HistoryRow } from '../src/components/terminal/experiments/ResearchHistory'

const row = (over: Partial<HistoryRow>): HistoryRow => ({
  id: 'EXP-1', status: 'COMPLETE', result: 'NEGATIVE', title: 'A study', summary: 'It found nothing.',
  negative_or_inconclusive: true, promoted: false, holdout_touched: false, ...over,
})

test('a recorded result reads as words', () => {
  assert.equal(resultLabel('NO_ORDERING_GAIN'), 'No ordering gain')
  assert.equal(resultLabel('IMPROVES_ONLY_LINEAR'), 'Improves linear model only')
  assert.equal(resultLabel('ANALYST_NO_RELIABLE_VALUE'), 'No reliable value')
  assert.deepEqual(studyResult({ id: 'EXP-1', hist: row({ result: 'COST_EFFECT_ONLY' }) }), { word: 'Cost effect only', passed: false })
})

test('a finding is its title and summary, with a title that restates the state left out', () => {
  assert.equal(studySummary({ id: 'EXP-1', hist: row({ title: 'Ranking objectives', summary: 'No ordering gain.' }) }), 'Ranking objectives. No ordering gain.')
  assert.equal(
    studySummary({ id: 'EXP-8', hist: row({ status: 'PREREGISTERED_NOT_RUN', result: 'NOT_RUN', title: 'Preregistered; not run', summary: 'Registered but not executed.' }) }),
    'Registered but not executed.',
  )
  assert.equal(studySummary({ id: 'EXP-1', hist: row({ caveat: 'one seed was seen early.' }) }), 'A study. It found nothing. Caveat: one seed was seen early.')
})

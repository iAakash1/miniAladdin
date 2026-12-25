// Runs in a row that changed nothing read as one line on the activity feed.
import { strict as assert } from 'node:assert'
import test from 'node:test'

import { runItems } from '../src/components/company/Activity'
import type { AnalysisSnapshot } from '../src/lib/history'

const run = (ts: string, extra: Partial<AnalysisSnapshot> = {}): AnalysisSnapshot => ({
  ts, verdict: 'Buy', rawVerdict: 'BUY', confidence: 47, riskLevel: 'LOW', rawScore: 0.2,
  momentumScore: 0.1, fundamentalScore: 0.1, newsScore: 0, macroGate: 1, srm: 1,
  regimes: [], factors: [], price: 350, ...extra,
})

test('identical runs after the first fold into one dated line', () => {
  const items = runItems([
    run('2026-12-25T10:00:00Z'),
    run('2026-12-25T10:05:00Z'),
    run('2026-12-25T10:10:00Z'),
    run('2026-12-25T10:15:00Z'),
  ])
  assert.equal(items.length, 2)
  assert.equal(items[0].detail, 'first run recorded in this browser')
  assert.equal(items[1].detail, '3 runs in a row, no material change')
  assert.equal(items[1].date, '2026-12-25T10:15:00Z')
  assert.equal(items[1].tag, 'Run')
})

test('a run that changed something stays its own line', () => {
  const items = runItems([
    run('2026-12-25T10:00:00Z'),
    run('2026-12-25T10:05:00Z'),
    run('2026-12-25T10:10:00Z', { confidence: 52 }),
    run('2026-12-25T10:15:00Z', { confidence: 52 }),
  ])
  assert.deepEqual(items.map((i) => i.detail), [
    'first run recorded in this browser',
    'no material change from the previous run',
    'confidence +5',
    'no material change from the previous run',
  ])
})

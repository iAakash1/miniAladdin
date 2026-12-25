/**
 * The research timeline reads one act as one entry: a training run that
 * registers many models, or an audit that retires a whole study, is one line
 * with its records under it, and an update that only repeats the registration
 * or a recorded transition is not a second event.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { batchDays, registryEvents, type Entry } from '../src/components/terminal/timeline/ResearchTimeline'

const entry = (id: string, over: Partial<Entry> = {}): Entry => ({
  key: id, model_id: id, label: 'fwd_rank_21', status: 'experimental', ...over,
})

test('an update written with the registration is not a second event', () => {
  const events = registryEvents([entry('ridge', {
    created_at: '2026-08-29T14:37:04.281004+00:00',
    updated_at: '2026-08-29T14:37:04.281028+00:00',
  })])
  assert.deepEqual(events.map((e) => e.what), ['registered'])
})

test('an update that is a recorded transition is listed once, with both ends', () => {
  const events = registryEvents([entry('lasso', {
    status: 'retired',
    created_at: '2026-08-29T19:55:51.725582+00:00',
    updated_at: '2026-08-30T06:40:49.462308+00:00',
    status_history: [{ at: '2026-08-30T06:40:49.462308+00:00', from: 'experimental', to: 'retired', reason: 'VOID — study invalidated' }],
  })])
  assert.deepEqual(events.map((e) => e.what), ['registered', 'experimental → retired'])
  assert.deepEqual(events[1].move, { from: 'experimental', to: 'retired' })
  assert.equal(events[1].state, 'retired')
})

test('a later update with no transition behind it is still an event', () => {
  const events = registryEvents([entry('ols', {
    status: 'validated',
    created_at: '2026-08-29T10:00:00+00:00',
    updated_at: '2026-08-30T09:00:00+00:00',
  })])
  // The registry keeps only today's state, so it is read on the update that set it.
  assert.deepEqual(events.map((e) => e.what), ['registered', 'updated'])
  assert.equal(events[1].state, 'candidate')
})

test('records written in one minute by one act are one batch, across targets', () => {
  const at = (s: string) => `2026-08-30T07:52:${s}+00:00`
  const events = registryEvents([
    entry('ridge', { created_at: at('32.1') }),
    entry('lasso', { created_at: at('32.2'), label: 'fwd_ret_21' }),
    entry('ols', { created_at: at('59.0') }),
  ]).sort((a, b) => b.at.localeCompare(a.at))
  const days = batchDays(events)
  assert.equal(days.length, 1)
  const [day, batches] = days[0]
  assert.equal(day, '2026-08-30')
  assert.equal(batches.length, 1)
  assert.deepEqual(batches[0].events.map((e) => e.id), ['ols', 'lasso', 'ridge'])
  assert.equal(batches[0].at, at('59.0'), 'a batch takes its latest time')
})

test('a different reason, a different act or another minute starts a new batch', () => {
  const move = (id: string, at: string, reason: string): Entry => entry(id, {
    status: 'retired', created_at: '2026-08-29T10:00:00+00:00', updated_at: at,
    status_history: [{ at, from: 'experimental', to: 'retired', reason }],
  })
  const events = registryEvents([
    move('a', '2026-08-30T06:40:49+00:00', 'VOID — one defect'),
    move('b', '2026-08-30T06:40:50+00:00', 'VOID — one defect'),
    move('c', '2026-08-30T06:40:51+00:00', 'Superseded'),
    move('d', '2026-08-30T06:41:00+00:00', 'VOID — one defect'),
  ]).sort((x, y) => y.at.localeCompare(x.at))
  const [[, aug30], [, aug29]] = batchDays(events)
  assert.deepEqual(aug30.map((b) => b.events.map((e) => e.id).join('')), ['d', 'c', 'ba'])
  assert.deepEqual(aug29.map((b) => [b.what, b.events.length]), [['registered', 4]])
})

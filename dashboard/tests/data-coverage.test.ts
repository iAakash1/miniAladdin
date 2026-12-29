import { test } from 'node:test'
import assert from 'node:assert/strict'

import { newestSources } from '../src/components/terminal/data/Coverage'

const src = (id: string) => ({ dataset_id: id, min_date: '2012-01-03', max_date: '2026-08-28' })

function reader(payloads: Record<string, unknown>) {
  const asked: string[] = []
  const read = async <T,>(url: string): Promise<T> => {
    asked.push(url)
    if (!(url in payloads)) throw new Error(`404 ${url}`)
    return payloads[url] as T
  }
  return { read, asked }
}

test('the latest run supplies the sources when it records them', async () => {
  const { read, asked } = reader({ '/api/quant/latest': { experiment_id: 'EXP-006', dataset_sources: [src('a')] } })
  assert.deepEqual(await newestSources(read), { sources: [src('a')], experiment: 'EXP-006' })
  assert.deepEqual(asked, ['/api/quant/latest'])
})

test('a search over a frozen panel walks back to the run that recorded its sources', async () => {
  const { read } = reader({
    '/api/quant/latest': { experiment_id: 'EXP-007' },
    '/api/quant/experiments': { experiments: [
      { experiment_id: 'EXP-011', status: 'complete', generated_at: null },
      { experiment_id: 'EXP-007', status: 'complete', generated_at: '2026-09-01T03:33:07Z' },
      { experiment_id: 'EXP-006', status: 'complete', generated_at: '2026-08-30T14:52:08Z' },
      { experiment_id: 'EXP-002', void: true, status: 'void_no_artifact', generated_at: '2026-08-31T00:00:00Z' },
    ] },
    '/api/quant/experiments/EXP-006': { experiment_id: 'EXP-006', dataset_sources: [src('b')] },
  })
  assert.deepEqual(await newestSources(read), { sources: [src('b')], experiment: 'EXP-006' })
})

test('no run with sources is an empty answer, not an error', async () => {
  const { read } = reader({ '/api/quant/latest': { experiment_id: 'EXP-007' }, '/api/quant/experiments': { experiments: [] } })
  assert.deepEqual(await newestSources(read), { sources: [], experiment: null })
})

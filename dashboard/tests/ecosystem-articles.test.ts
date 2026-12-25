import { test } from 'node:test'
import assert from 'node:assert/strict'

import { byArticle, cleanSentence, splitTitle } from '../src/components/terminal/CompanyEcosystem'

test('a page title splits into the headline and its publisher', () => {
  assert.deepEqual(splitTitle("In the AI era, Apple's strengths may become its constraints | Reuters"), { title: "In the AI era, Apple's strengths may become its constraints", publisher: 'Reuters' })
  assert.deepEqual(splitTitle('Apple Q4 Review - Bloomberg'), { title: 'Apple Q4 Review', publisher: 'Bloomberg' })
  assert.deepEqual(splitTitle('Plain headline'), { title: 'Plain headline', publisher: null })
})

test('a lifted sentence loses the page title, markdown marks and page furniture', () => {
  assert.equal(cleanSentence('Deep Dive | MoatMap # Apple designs a small number of personal devices.', 'Deep Dive | MoatMap'), 'Apple designs a small number of personal devices.')
  assert.equal(cleanSentence('(AAPL): Deep Dive Research Report Technology sector | Nasdaq: AAPL |'), '')
  assert.equal(cleanSentence('November 4, 2026 · 40 min read Apple Inc.'), '')
  assert.equal(cleanSentence('Too short.'), '')
})

test('claims from the same page are listed once under it, in order', () => {
  const claim = (id: string, statement: string, url: string, title: string) => ({ id, statement, confidence: 1, evidence: [{ id, excerpt: '', source: { provider: 'web', title, url } }] })
  const groups = byArticle([
    claim('1', 'First sentence from the first page, long enough.', 'https://a.test/1', 'First page | Example'),
    claim('2', 'A sentence from the second page, long enough too.', 'https://b.test/2', 'Second page'),
    claim('3', 'Second sentence from the first page, also long.', 'https://a.test/1', 'First page | Example'),
  ])
  assert.deepEqual(groups.map((g) => [g.title, g.publisher, g.sentences.length]), [['First page', 'Example', 2], ['Second page', null, 1]])
})

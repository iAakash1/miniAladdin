import { test } from 'node:test'
import assert from 'node:assert/strict'

import { byArticle, cleanSentence, splitTitle } from '../src/components/terminal/CompanyEcosystem'

test('a page title splits into the headline and its publisher', () => {
  assert.deepEqual(splitTitle("In the AI era, Apple's strengths may become its constraints | Reuters"), { title: "In the AI era, Apple's strengths may become its constraints", publisher: 'Reuters' })
  assert.deepEqual(splitTitle('Apple Q4 Review - Bloomberg'), { title: 'Apple Q4 Review', publisher: 'Bloomberg' })
  assert.deepEqual(splitTitle('Plain headline'), { title: 'Plain headline', publisher: null })
  // The last separator wins, so a headline with its own dash keeps it.
  assert.deepEqual(splitTitle('Apple - the next decade - Bloomberg', 'https://www.bloomberg.com/a'), { title: 'Apple - the next decade', publisher: 'Bloomberg' })
  // A dash tail that does not name the page's site is part of the headline.
  assert.deepEqual(splitTitle('Apple - the next decade', 'https://www.bloomberg.com/a'), { title: 'Apple - the next decade', publisher: null })
  assert.deepEqual(splitTitle('Deep Dive | MoatMap', 'https://example.org/x'), { title: 'Deep Dive', publisher: 'MoatMap' })
  // A publisher known by its initials on its own site.
  assert.deepEqual(splitTitle('Apple Unveils a Foldable iPhone - The New York Times', 'https://www.nytimes.com/2026/a'), { title: 'Apple Unveils a Foldable iPhone', publisher: 'The New York Times' })
  assert.deepEqual(splitTitle('Apple and the courts - Los Angeles Times', 'https://www.latimes.com/b'), { title: 'Apple and the courts', publisher: 'Los Angeles Times' })
  assert.deepEqual(splitTitle('Apple buys back stock - The Wall Street Journal', 'https://www.wsj.com/c'), { title: 'Apple buys back stock', publisher: 'The Wall Street Journal' })
})

test('a lifted sentence loses the page title, markdown marks and page furniture', () => {
  assert.equal(cleanSentence('Deep Dive | MoatMap # Apple designs a small number of personal devices.', 'Deep Dive | MoatMap'), 'Apple designs a small number of personal devices.')
  assert.equal(cleanSentence('(AAPL): Deep Dive Research Report Technology sector | Nasdaq: AAPL |'), '')
  assert.equal(cleanSentence('November 4, 2026 · 40 min read Apple Inc.'), '')
  assert.equal(cleanSentence('Too short.'), '')
  // Lines that are headings, labels and dates go; the prose stays.
  assert.equal(cleanSentence('Morningstar\nTable of Contents\nAhead of Earnings, Is Apple Stock a Buy?', 'Ahead of Earnings, Is Apple Stock a Buy? | Morningstar'), '')
  assert.equal(
    cleanSentence('Apple Risks Losing the AI Agent War With an Outdated Playbook\nAlso: The company prepares new iPhones for early 2027.'),
    'Also: The company prepares new iPhones for early 2027.',
  )
  assert.equal(
    cleanSentence("(AAPL) \n\nBy A Writer\n\nDec 4, 2026\n\n# The Bottom Line\n\n$AAPL ( \u25bc 1.77% ) Apple is one of the greatest businesses ever built."),
    'Apple is one of the greatest businesses ever built.',
  )
  assert.equal(cleanSentence('DEEP DIVE A long report on how Apple designs its devices.'), 'A long report on how Apple designs its devices.')
  // As the page sent it: the label sits on a line of its own.
  assert.equal(
    cleanSentence(
      'Apple (AAPL) Deep Dive: Moat, Valuation and Risks (Nov 2026) | MoatMap\n\n# Apple Deep Dive\n\nTechnology Generated 29 Nov 2026\n\nDEEP DIVE 10,000+ word research report\n\nApple designs a small number of personal devices: a phone, a laptop and desktop line, a tablet, a watch, earphones, a headset and now a home display.',
      'Apple (AAPL) Deep Dive: Moat, Valuation and Risks (Nov 2026) | MoatMap',
    ),
    'Apple designs a small number of personal devices: a phone, a laptop and desktop line, a tablet, a watch, earphones, a headset and now a home display.',
  )
  // Cut short by the page: said so.
  assert.equal(cleanSentence('At about $350 you are paying for perfection plus a premium, betting the AI narrative deliv'), 'At about $350 you are paying for perfection plus a premium, betting the AI narrative deliv\u2026')
})

test('a sentence split after an abbreviation is rejoined, a stray fragment left out', () => {
  const claim = (id: string, statement: string) => ({ id, statement, confidence: 1, evidence: [{ id, excerpt: '', source: { provider: 'web', title: 'Page | Example', url: 'https://a.test/1' } }] })
  const [group] = byArticle([
    claim('1', 'It left the company open to antitrust pressure in the U.S.'),
    claim('2', 'and abroad, including new European rules on competition.'),
    claim('3', 'Apple sells to consumers and businesses around the world...'),
    claim('4', 'is trading near the top of its recent range.'),
  ])
  assert.deepEqual(group.sentences, [
    'It left the company open to antitrust pressure in the U.S. and abroad, including new European rules on competition.',
    'Apple sells to consumers and businesses around the world...',
  ])
})

test('a sentence that opens with a brand or an acronym is kept whole', () => {
  const claim = (id: string, statement: string) => ({ id, statement, confidence: 1, evidence: [{ id, excerpt: '', source: { provider: 'web', title: 'Page | Example', url: 'https://a.test/1' } }] })
  const [group] = byArticle([
    claim('1', 'The devices are designed and sold by Apple Inc.'),
    claim('2', 'iPad sales fell for a third quarter in a row.'),
    claim('3', 'iPhone revenue rose 6% from a year earlier, led by the Pro models.'),
  ])
  assert.deepEqual(group.sentences, [
    'The devices are designed and sold by Apple Inc.',
    'iPad sales fell for a third quarter in a row.',
    'iPhone revenue rose 6% from a year earlier, led by the Pro models.',
  ])
  assert.equal(cleanSentence('SEC EDGAR filings show Apple bought back $25 billion of stock.'), 'SEC EDGAR filings show Apple bought back $25 billion of stock.')
  assert.equal(cleanSentence('AMD CEO Lisa Su said the company is gaining share in data centers.'), 'AMD CEO Lisa Su said the company is gaining share in data centers.')
  assert.equal(cleanSentence('GAAP EPS rose 12% to $1.85 in the quarter, ahead of estimates.'), 'GAAP EPS rose 12% to $1.85 in the quarter, ahead of estimates.')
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

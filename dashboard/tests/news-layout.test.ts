import { test } from 'node:test'
import assert from 'node:assert/strict'

import { companyNews, isPackageListing, spokenList } from '../src/lib/news/listings'
import { publisherCase, sourceLabel } from '../src/lib/identity'

test('a package-registry listing is told apart from company news', () => {
  assert.equal(isPackageListing({ source: 'Pypi.org', url: 'https://pypi.org/project/octio/' }), true)
  assert.equal(isPackageListing({ source: 'npm', url: 'https://www.npmjs.com/package/aapl-quote' }), true)
  assert.equal(isPackageListing({ source: 'Reuters', url: 'https://www.reuters.com/markets/apple' }), false)
  assert.equal(isPackageListing({ source: 'Biztoc.com', url: '' }), false)
})

test('a publisher name sent in capitals reads in title case, initials kept', () => {
  assert.equal(publisherCase('EUROPE SAYS'), 'Europe Says')
  assert.equal(publisherCase('CNBC MARKETS'), 'CNBC Markets')
  assert.equal(publisherCase('CNBC'), 'CNBC')
  assert.equal(publisherCase('BBC NEWS'), 'BBC News')
  assert.equal(publisherCase('BBC'), 'BBC')
  assert.equal(publisherCase('USA TODAY'), 'USA Today')
  assert.equal(publisherCase('THE WALL STREET JOURNAL'), 'The Wall Street Journal')
  assert.equal(publisherCase('CNET'), 'CNET')
  assert.equal(publisherCase('CNET NEWS'), 'CNET News')
  assert.equal(publisherCase('KTLA'), 'KTLA')
  // Three-letter words are words unless known to be initials.
  assert.equal(publisherCase('FOX BUSINESS'), 'Fox Business')
  assert.equal(publisherCase('DOW JONES NEWSWIRES'), 'Dow Jones Newswires')
  assert.equal(publisherCase('SACRAMENTO BEE'), 'Sacramento Bee')
  assert.equal(publisherCase('ARS TECHNICA'), 'Ars Technica')
  assert.equal(publisherCase('SKY NEWS'), 'Sky News')
  assert.equal(publisherCase('ABC NEWS'), 'ABC News')
  assert.equal(publisherCase('LA TIMES'), 'LA Times')
  assert.equal(publisherCase('AP NEWS'), 'AP News')
  assert.equal(publisherCase('LE MONDE'), 'Le Monde')
  assert.equal(publisherCase('WABC-TV'), 'WABC-TV')
  assert.equal(publisherCase('KQED-FM NEWS'), 'KQED-FM News')
  assert.equal(publisherCase('COCA-COLA JOURNAL'), 'Coca-Cola Journal')
  assert.equal(publisherCase('BANK OF AMERICA'), 'Bank of America')
  assert.equal(publisherCase('NEW YORK POST'), 'New York Post')
  assert.equal(publisherCase('NASA WATCH'), 'NASA Watch')
  assert.equal(publisherCase('SiliconANGLE News'), 'SiliconANGLE News')
  assert.equal(sourceLabel('🔴 BREAKING | EUROPE SAYS'), 'Europe Says')
})

test('package listings are always set apart, even when nothing else came back', () => {
  const pypi = { source: 'Pypi.org', url: 'https://pypi.org/project/x/' }
  const story = { source: 'Reuters', url: 'https://www.reuters.com/a' }
  assert.deepEqual(companyNews([story, pypi]), { stories: [story], listings: [pypi] })
  assert.deepEqual(companyNews([pypi]), { stories: [], listings: [pypi] })
  assert.equal(spokenList(['GNews', 'Marketaux', 'NewsAPI']), 'GNews, Marketaux and NewsAPI')
  assert.equal(spokenList(['GNews', 'Marketaux']), 'GNews and Marketaux')
})

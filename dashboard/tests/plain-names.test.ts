/* Ids are for matching and logs. A reader is shown a name.

   Two lists turn one into the other: where a figure came from, and what the
   research programme calls its measures, gates and costs. Both must leave an
   unknown id alone, because a guessed name credits the wrong source. */
import { strict as assert } from 'node:assert'
import test from 'node:test'

import { plainHead, researchLabel } from '../src/lib/researchLabels'
import { readerError } from '../src/lib/failure'
import { inputNote } from '../src/lib/providerHealth'
import { stateWords } from '../src/lib/prose'
import { sourceName } from '../src/lib/sources'

test('a source is shown by its own name, alone or in a list', () => {
  assert.equal(sourceName('yfinance'), 'Yahoo Finance')
  assert.equal(sourceName('polygon, tiingo'), 'Polygon.io, Tiingo')
  assert.equal(sourceName('finnhub symbol search'), 'Finnhub symbol search')
  assert.equal(sourceName('FRED'), 'FRED')
  assert.equal(sourceName('FRED, computed locally'), 'FRED, computed locally')
})

test('an unknown source is printed as it came, and a missing one is nothing', () => {
  assert.equal(sourceName('zerohedge.com'), 'zerohedge.com')
  assert.equal(sourceName('Reuters'), 'Reuters')
  assert.equal(sourceName(''), null)
  assert.equal(sourceName(null), null)
  assert.equal(sourceName(undefined), null)
})

test('research labels read as words and keep their acronyms', () => {
  assert.equal(researchLabel('ic_t_stat'), 'IC t-stat')
  assert.equal(researchLabel('cvar_historical_95'), 'CVaR 95')
  assert.equal(researchLabel('risk_parity'), 'Risk parity')
  assert.equal(researchLabel('survives_search_size'), 'Survives search size')
})

test('a state in capitals at the head of a reason becomes a word', () => {
  assert.equal(plainHead('VOID — invalidated by a defect'), 'Void: invalidated by a defect')
  assert.equal(plainHead('SEC filings are late'), 'SEC filings are late')
})

test('an empty setting is never shown to a reader by its variable name', () => {
  assert.equal(readerError('QUANT_INFERENCE_URL is not set'), 'This service is not set up on this deployment')
})

test('why an input is missing is said in words, provider by provider', () => {
  assert.equal(
    inputNote('alpha_vantage: not_entitled; finnhub: timeout'),
    'Alpha Vantage: plan does not include this data; Finnhub: timed out',
  )
  assert.equal(
    inputNote('primary (alpha_vantage) unavailable, fell back'),
    'Alpha Vantage gave no answer, so another source was used',
  )
  assert.equal(inputNote('every news vendor failed'), 'every news vendor failed')
  assert.equal(inputNote(null), null)
})

test('a state quoted in a sentence is a word, and a ticker stays a ticker', () => {
  assert.equal(stateWords('BUY at 53% confidence with MEDIUM risk.'), 'Buy at 53% confidence with medium risk.')
  assert.equal(stateWords('Risk is LOW with a risk score of 21.'), 'Risk is low with a risk score of 21.')
  assert.equal(stateWords('HIGH risk. The economy is STABLE.'), 'High risk. The economy is stable.')
  assert.equal(stateWords('LOW trades at 38.92 times earnings.'), 'LOW trades at 38.92 times earnings.')
})

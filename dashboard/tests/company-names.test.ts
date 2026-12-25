/* Vendors send names in capitals; the product shows them as the company writes
   them, as far as a rule can. */
import { strict as assert } from 'node:assert'
import test from 'node:test'

import { edgePhrase } from '../src/lib/knowledge'
import { titleCase } from '../src/lib/text'

const CASES: Array<[given: string, ticker: string, shown: string]> = [
  ['APPLE INC', 'AAPL', 'Apple Inc.'],
  ['SAP SE', 'SAP', 'SAP SE'],
  ['IBM', 'IBM', 'IBM'],
  ['RH', 'RH', 'RH'],
  ['BP PLC', 'BP', 'BP PLC'],
  ["MCDONALD'S CORP", 'MCD', "McDonald's Corp."],
  ["O'REILLY AUTOMOTIVE INC", 'ORLY', "O'Reilly Automotive Inc."],
  ['J.M. SMUCKER CO', 'SJM', 'J.M. Smucker Co.'],
  ['CVS HEALTH CORP', 'CVS', 'CVS Health Corp.'],
  ['BALL CORP', 'BALL', 'Ball Corp.'],
  ['ST JOE CO', 'JOE', 'St Joe Co.'],
  ['iShares Trust', 'IVV', 'iShares Trust'],
]

for (const [given, ticker, shown] of CASES) {
  test(`${given} is shown as ${shown}`, () => assert.equal(titleCase(given, ticker), shown))
}

test('a relationship reads the right way round from either end', () => {
  assert.equal(edgePhrase('parent_of'), 'Parent of')
  assert.equal(edgePhrase('parent_of', false), 'Subsidiary of')
  assert.equal(edgePhrase('partner_with'), 'Partner with')
})

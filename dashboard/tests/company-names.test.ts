/* Vendors send names in capitals; the product shows them as the company writes
   them, as far as a rule can. */
import { strict as assert } from 'node:assert'
import test from 'node:test'

import { edgePhrase, edgeRole } from '../src/lib/knowledge'
import { entityName, titleCase } from '../src/lib/text'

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
  ['DOW INC', 'DOW', 'Dow Inc.'],
  ['GAP INC', 'GAP', 'Gap Inc.'],
  ['AON PLC', 'AON', 'Aon PLC'],
  ['ARM HOLDINGS PLC', 'ARM', 'Arm Holdings PLC'],
  ['RIO TINTO PLC', 'RIO', 'Rio Tinto PLC'],
  ['GE HEALTHCARE TECHNOLOGIES INC', 'GEHC', 'GE Healthcare Technologies Inc.'],
  ['MSCI INC', 'MSCI', 'MSCI Inc.'],
  ['CBRE GROUP INC', 'CBRE', 'CBRE Group Inc.'],
  ['APOLLO GLOBAL MGMT INC', 'APO', 'Apollo Global Mgmt Inc.'],
  ['iShares Trust', 'IVV', 'iShares Trust'],
]

for (const [given, ticker, shown] of CASES) {
  test(`${given} is shown as ${shown}`, () => assert.equal(titleCase(given, ticker), shown))
}

test('a graph name starts with a capital, and a styled name keeps its own', () => {
  assert.equal(entityName('computer hardware'), 'Computer hardware')
  assert.equal(entityName('software industry'), 'Software industry')
  assert.equal(entityName('iPod'), 'iPod')
  assert.equal(entityName('eBay'), 'eBay')
  assert.equal(entityName('IPod touch'), 'iPod touch')
  assert.equal(entityName('IBM'), 'IBM')
  assert.equal(entityName('S&P 500'), 'S&P 500')
  assert.equal(entityName('3M'), '3M')
})

test('a relationship reads the right way round from either end', () => {
  assert.equal(edgePhrase('parent_of'), 'Parent of')
  assert.equal(edgePhrase('parent_of', false), 'Subsidiary of')
  // Stored from the parent to the company ("parent organization").
  assert.equal(edgePhrase('subsidiary_of'), 'Parent of')
  assert.equal(edgePhrase('subsidiary_of', false), 'Subsidiary of')
  // Stored from the company to its owner ("owned by").
  assert.equal(edgePhrase('owns'), 'Owned by')
  assert.equal(edgePhrase('owns', false), 'Owns')
})

test('a role names what the other entity is, and only an industry is one', () => {
  assert.equal(edgeRole('owns'), 'Owner')
  assert.equal(edgeRole('subsidiary_of'), 'Parent')
  assert.equal(edgeRole('belongs_to', 'industry'), 'Industry')
  assert.equal(edgeRole('belongs_to', 'technology'), 'Group')
  assert.equal(edgeRole('partners_with'), 'Partners with')
  assert.equal(edgePhrase('partner_with'), 'Partner with')
})

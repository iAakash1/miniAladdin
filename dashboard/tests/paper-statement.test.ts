/* The paper account is printed as a short statement: cash, invested, and the
   equity they come to. The total gets a double line and an added-up mark only
   when the page has added the printed parts and they came to the broker's
   equity. These pin that check and the fact that nothing else draws the mark.

   The figures are the preview fixture's: with cash at 61,204.55 the parts come
   to 90,024.55, not the 104,218.37 equity, so the total is not ruled off; with
   cash at 75,398.37 they come to exactly 104,218.37 and it is. */
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

import { addsUp, printCents } from '../src/lib/paper'

test('parts that come to the total add up', () => {
  assert.equal(addsUp([75398.37, 28820.0], 104218.37), true)
  assert.equal(addsUp([100000, 0], 100000), true)
})

test('parts that miss the total by any amount do not', () => {
  assert.equal(addsUp([61204.55, 28820.0], 104218.37), false)
  assert.equal(addsUp([75398.36, 28820.0], 104218.37), false, 'one cent short still counts as short')
})

test('a short position is a negative part of the sum', () => {
  // Short proceeds sit in cash and the short is owed, so it is subtracted.
  assert.equal(addsUp([101000, 0, -1000], 100000), true)
  assert.equal(addsUp([101000, 0], 100000), false)
})

test('a missing figure proves nothing either way', () => {
  assert.equal(addsUp([null, 28820.0], 104218.37), null)
  assert.equal(addsUp([75398.37, 28820.0], null), null)
})

test('the check runs on the cents as printed, not on digits nobody sees', () => {
  // 0.004 + 0.004 is 0.008, which would round to 0.01. Printed, the column reads
  // 0.00 + 0.00 = 0.01, which does not add up, so neither does the check.
  assert.equal(addsUp([0.004, 0.004], 0.01), false)
  // Sums of decimals that floating point cannot hold exactly still add up.
  assert.equal(addsUp([0.1, 0.2], 0.3), true)
  assert.equal(addsUp([61204.55, 43013.82], 104218.37), true)
})

test('a statement prints every cent, never 1.04M', () => {
  assert.equal(printCents(1042183.7), '1,042,183.70')
  assert.equal(printCents(28820), '28,820.00')
  assert.equal(printCents(-1000), '-1,000.00')
  assert.equal(printCents(-0.001), '0.00', 'a loss too small to print is not a loss')
})

const SRC = new URL('../src/', import.meta.url).pathname
const DESK = readFileSync(join(SRC, 'components/terminal/paper/PaperWorkspace.tsx'), 'utf8')
const CSS = readFileSync(join(SRC, 'styles/system.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

test('the desk draws the double line and the mark only behind the check', () => {
  const band = DESK.slice(DESK.indexOf('function AccountBand'), DESK.indexOf('function Session'))
  assert.match(band, /const balanced = addsUp\(/)
  // The mark is inside the passing branch, and only there.
  assert.equal(band.match(/<Tick /g)?.length, 1, 'the account draws more than one mark')
  assert.match(band, /\{balanced \? \(\s*<small className="acct__added"><Tick kind="added" \/>/)
  // The attribute the double line hangs on is set only when the check passed.
  assert.match(band, /data-balanced=\{balanced \? 'true' : undefined\}/)
  // A failed check says so, rather than leaving the reader to spot it.
  assert.match(band, /\{balanced === false \? \(/)
  assert.match(band, /do not add up to the equity the broker reports/)
  // The double line and the line above the total exist only under that attribute.
  for (const rule of CSS.match(/[^{}]*\.acct__total[^{}]*\{[^}]*\}/g) ?? []) {
    if (/border-(top|bottom): 1px solid var\(--ink-faint\)|border-top: 1px solid var\(--rule-control\)/.test(rule)) {
      assert.match(rule, /\.acct__sum\[data-balanced\]/, `a total line is drawn without the check: ${rule.trim()}`)
    }
  }
})

test('nothing else on the desk is ruled off as a total', () => {
  // The positions, the ticket's estimate and the day's change are not checked
  // sums, so they carry no caret, no total line and no double line.
  const rest = DESK.slice(0, DESK.indexOf('function AccountBand')) + DESK.slice(DESK.indexOf('function Session'))
  assert.doesNotMatch(rest, /<Tick\b|data-balanced/)
  const ticket = readFileSync(join(SRC, 'components/terminal/paper/TradeTicket.tsx'), 'utf8')
  assert.doesNotMatch(ticket, /<Tick\b|data-balanced/)
})

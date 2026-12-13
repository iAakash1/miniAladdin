/* The paper desk is where orders are placed, so what it must never do is the
   part worth pinning.

   Buying from this page is the one action in the product that talks to a
   broker. These assert the shape that keeps it safe: nothing here turns a
   click into a submitted order in one step, a row's Buy or Sell only fills in
   a ticket, cancelling asks twice, and the screen cannot be mistaken for a
   live account. They read source, as the thesis and table tests do, because
   rendering this page needs a configured broker account. */
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

const ROOT = new URL('../src/', import.meta.url).pathname
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8')
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')

const TICKET = read('components/terminal/paper/TradeTicket.tsx')
const DESK = read('components/terminal/paper/PaperWorkspace.tsx')
const SYSTEM_CSS = read('styles/system.css')

test('an order is placed from exactly one place, and only after a review', () => {
  const src = code(TICKET)
  // One call site for placing, inside the function the review's confirm button runs.
  assert.equal(src.match(/api\.place\(/g)?.length, 1, 'the ticket places an order from more than one place')
  const place = src.slice(src.indexOf('const place = (preview: OrderPreview)'))
  assert.match(place.slice(0, 400), /api\.place\(/, 'placing is not inside place()')
  // place() needs a preview as its argument, so it cannot be called without one.
  assert.match(src, /onPlace=\{\(\) => place\(stage\.preview\)\}/)
  // The form's own submit only asks the broker to review.
  const form = src.slice(src.indexOf('<form'), src.indexOf('</form>'))
  assert.match(form, /onSubmit=\{\(e\) => \{ e\.preventDefault\(\); review\(\) \}\}/)
  assert.doesNotMatch(form, /place\(|api\.place/, 'the form can place an order without the review step')
})

test('the review is the same one the company page uses, and it names the environment', () => {
  assert.match(TICKET, /import \{ Placed, Review \} from '\.\/OrderTicket'/)
  const ticket = read('components/terminal/paper/OrderTicket.tsx')
  assert.match(ticket, /Confirm paper order/)
  assert.match(ticket, /No real money moves/)
})

test('a position row fills in the ticket and nothing else', () => {
  const src = code(DESK)
  // The desk itself never reaches the broker to place or preview.
  assert.doesNotMatch(src, /\bplaceOrder\b|\bpreviewOrder\b/, 'the desk imports a way to place an order')
  const trade = src.slice(src.indexOf('const trade = ('), src.indexOf('const tabs'))
  assert.match(trade, /setSeed\(/)
  assert.doesNotMatch(trade, /api\.|cancel\(|onChanged/, 'a row action does more than fill in the ticket')
})

test('cancelling an order asks twice', () => {
  const src = code(DESK)
  // The first button only arms the confirmation; the broker is called from the second.
  assert.match(src, /onClick=\{\(\) => setPending\(\{ id: o\.id, at: 'confirm' \}\)\}/)
  assert.match(src, /onClick=\{\(\) => run\(o\.id\)\}/)
  assert.equal(src.match(/\bcancel\(id\)/g)?.length, 1, 'cancel is reachable from more than one place')
  // Only an order the broker could still fill offers it.
  assert.match(src, /OPEN_ORDER\.includes\(/)
  assert.doesNotMatch(src.slice(src.indexOf('const OPEN_ORDER'), src.indexOf('type Cancelling')), /'filled'|'canceled'|'rejected'/)
})

test('the environment is named where the order is made, not only in a banner', () => {
  assert.match(TICKET, /<Status state="paper" label="PAPER" \/>/)
  assert.match(TICKET, /Simulated, no real money/)
  assert.match(TICKET, /paper environment, which\s+settles nothing/)
  assert.match(DESK, /<Status state="paper" label="PAPER · ALPACA" \/>/)
})

test('the cost shown while typing is an estimate and says who decides', () => {
  assert.match(TICKET, /Estimated \{side === 'buy' \? 'cost' : 'proceeds'\}/)
  assert.match(TICKET, /The broker confirms the real figure on review/)
  // A market order's price is the last price, said so rather than implied.
  assert.match(TICKET, /a market order may fill elsewhere/)
})

test('the ticket cannot be pointed anywhere but the paper endpoints', () => {
  // Every broker call goes through lib/paper, whose client refuses any other host.
  assert.match(TICKET, /from '@\/lib\/paper'/)
  assert.doesNotMatch(code(TICKET), /fetch\(|alpaca\.markets|api\.alpaca/, 'the ticket reaches a host on its own')
})

test('an unrecorded thesis stays unrecorded', () => {
  // Same rule as the company-page ticket: only what was typed, and only if typed.
  const src = code(TICKET)
  assert.match(src, /const text = thesis\.trim\(\)/)
  assert.match(src, /if \(text\) \{/)
  assert.match(src, /orderId: order\.id/)
})

test('the ready desk has no process diagram and the banner has no hatching', () => {
  // The gate diagram explains a closed account. On an open one it was a slide.
  const ready = DESK.slice(DESK.indexOf('export function PaperDesk'), DESK.indexOf('function AccountBand'))
  assert.doesNotMatch(ready, /PaperGates|<Ribbon/, 'the ready desk carries the closed-state furniture')
  const ribbon = /\.paper-ribbon \{[^}]*\}/.exec(SYSTEM_CSS)?.[0] ?? ''
  assert.ok(ribbon, 'the ribbon rule is gone')
  assert.doesNotMatch(ribbon, /repeating-linear-gradient/, 'the ribbon is hatched again')
})

test('the book scrolls rather than wrapping, and its actions stay in reach', () => {
  assert.match(SYSTEM_CSS, /\.desk__panel \.sys-table th, \.desk__panel \.sys-table td \{[^}]*white-space: nowrap/)
  assert.match(SYSTEM_CSS, /\.desk__panel td\.desk__acts \{[^}]*position: sticky/)
})

test('the desk stacks the ticket above the market and the book on a narrow screen', () => {
  const narrow = /@media \(max-width: 1100px\) \{\s*\.desk \{[\s\S]*?\}\s*\.desk__aside/.exec(SYSTEM_CSS)?.[0] ?? ''
  assert.match(narrow, /'acct'\s*'aside'\s*'market'\s*'book'/)
})

/* ── the market board and the wider search ─────────────────────────────────── */

const BOARD = read('components/terminal/paper/MarketBoard.tsx')

test('a market row fills in the ticket and nothing else', () => {
  const src = code(BOARD)
  // The board cannot reach the broker: no order, no preview, no cancel, no authed fetch.
  assert.doesNotMatch(src, /placeOrder|previewOrder|cancelOrder|authFetch|@\/lib\/paper|api\.place/,
    'the board can place or change an order')
  // Its only way out is the callback the desk gave it, called from one button.
  assert.equal(src.match(/onBuy\(/g)?.length, 1, 'the board has more than one way to act')
  assert.match(src, /onClick=\{\(\) => onBuy\(row\.symbol\)\}/)
  // And the desk's handler for it only fills in the ticket, the same as a position row.
  assert.match(code(DESK), /<MarketBoard onBuy=\{\(symbol\) => trade\(symbol, 'buy'\)\}/)
})

test('trending is never shown without the model signal beside it', () => {
  const src = code(BOARD)
  // The signal is a column of every ordering, not an option of one.
  const head = src.slice(src.indexOf('<thead>'), src.indexOf('</thead>'))
  assert.match(head, /Model signal/)
  assert.match(src, /<SignalWord\s+signal=\{row\.model_signal\}/)
  // The caution about what trending means is the text of the ordering itself.
  const trending = src.slice(src.indexOf("key: 'trending'"), src.indexOf("key: 'overall'"))
  assert.match(trending, /Not a recommendation/)
})

test('the board is built from the product\'s own rankings, not from the broker', () => {
  assert.match(BOARD, /from '@\/lib\/explore'/)
  assert.match(BOARD, /fetchExplore\(\{ category, limit: ROWS \}\)/)
})

test('a slow answer for the ordering someone just left is never shown under the new one', () => {
  const src = code(BOARD)
  assert.match(src, /let alive = true/)
  assert.match(src, /if \(alive\) setRead\(\{ lens: lensKey, attempt, response \}\)/)
  assert.match(src, /read\.lens === lensKey && read\.attempt === attempt/)
})

test('the ticket searches everything the broker lists, and falls back only when it cannot', () => {
  const src = code(TICKET)
  const search = src.slice(src.indexOf('async function searchEverything'), src.indexOf('export const LIVE_API'))
  assert.match(search, /searchPaperAssets\(query, signal\)/)
  assert.match(search, /searchSecurities\(query, signal\)/)
  // Cancelling a search is not a failure to fall back from.
  assert.match(search, /if \(signal\.aborted\) throw error/)
  assert.match(src, /search: searchEverything/)
})

test('not knowing whether the market is open never takes the account down with it', () => {
  const src = code(DESK)
  assert.match(src, /fetchPaperClock\(\)\.catch\(\(\) => null\)/)
  // Said nowhere when it is unknown, rather than guessed.
  assert.match(src, /if \(!clock \|\| clock\.is_open === null\) return null/)
})

test('a closed market and a whole-share listing are said before the order is reviewed', () => {
  assert.match(TICKET, /Market closed/)
  assert.match(TICKET, /A day order is held by the broker/)
  assert.match(TICKET, /trades in whole shares only/)
})

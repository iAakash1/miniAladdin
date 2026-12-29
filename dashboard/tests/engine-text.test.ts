// Sentences the engine writes: identifiers keep their spelling and are set in
// the code face, and only an ordinary opening word gets a capital.
import { strict as assert } from 'node:assert'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EngineText from '../src/components/system/EngineText'

const html = (text: string) => renderToStaticMarkup(createElement(EngineText, { text }))

test('an ordinary sentence gets a capital', () => {
  assert.equal(html('retained but superseded'), 'Retained but superseded')
})

test('an opening identifier keeps its spelling and is set as code', () => {
  assert.equal(html('fwd_rank_21 is a rank'), '<span class="sys-mono">fwd_rank_21</span> is a rank')
})

test('identifiers and protocol names inside a sentence are set as code', () => {
  assert.equal(
    html('trial omitted inner_cv_scheme; MODEL-LAB requires three'),
    'Trial omitted <span class="sys-mono">inner_cv_scheme</span>; <span class="sys-mono">MODEL-LAB</span> requires three',
  )
})

test('backticks become code without the backticks', () => {
  assert.equal(html('set `alpha` higher'), 'Set <span class="sys-mono">alpha</span> higher')
})

test('full-precision floats are rounded to four places', () => {
  assert.equal(html('gross Sharpe -0.2466730604817871, net 0.14'), 'Gross Sharpe -0.2467, net 0.14')
})

test('a state shouted in capitals reads as an ordinary word', () => {
  assert.equal(html('this makes it a DEVELOPMENT candidate'), 'This makes it a development candidate')
})

test('shouted caveats and verdicts read as ordinary words', () => {
  assert.equal(html('NOT APPLICABLE — the input is a rank series'), 'Not applicable — the input is a rank series')
  assert.equal(html('NO PRODUCTION CANDIDATE'), 'No production candidate')
  assert.equal(html('Signal survives significance but NOT costs'), 'Signal survives significance but not costs')
})

test('an optional plural agrees with the count in front of it', () => {
  assert.equal(html('the best of 1029 zero-skill configuration(s), scaled'), 'The best of 1029 zero-skill configurations, scaled')
  assert.equal(html('execution lag 1 rebalance period(s).'), 'Execution lag 1 rebalance period.')
  assert.equal(html('21 symbol(s) skipped'), '21 symbols skipped')
})

test('LOW is lowered as a level but kept as a ticker', () => {
  assert.equal(html('The engine returns a Buy with LOW risk'), 'The engine returns a Buy with low risk')
  assert.equal(html('Volatility is LOW this quarter'), 'Volatility is low this quarter')
  assert.equal(html('LOW reported earnings above HD'), 'LOW reported earnings above HD')
})

test('a file path is set as code in one piece', () => {
  assert.equal(
    html('no holdout contract at docs/HOLDOUT_CONTRACT.md. Retry'),
    'No holdout contract at <span class="sys-mono">docs/HOLDOUT_CONTRACT.md</span>. Retry',
  )
})

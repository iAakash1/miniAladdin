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

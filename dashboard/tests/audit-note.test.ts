/* The landing page says its figures can be checked. These are the checks.

   Every mark on the page makes one claim: a tick says a figure in a sentence is
   the stored value, a caret says a column was added up again, a hollow circle
   says something is missing, and a hatched bar says a passage was withheld. If
   any of those stops being true of the recorded run, the page must not keep
   drawing it, so each one is held to the run here, and the arithmetic is held
   to the engine's own source. */

import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

import { FAMILY_ORDER } from '../src/components/company/derive'
import { FACTS, LINES, LINE_OF, MATCHED, SOURCES, agrees } from '../src/components/marketing/noteData'
import {
  AVERAGE_AGREES, COUNTS, COUNT_SUM, DAYS, DAYS_FOR_12_MONTHS, PARTS, SHORT_BY, SQUASH_AGREES, WINDOW,
} from '../src/components/marketing/numberData'
import { recordedAnalysis as a } from '../src/components/marketing/recordedRun'
import { layWalk, zoneOf } from '../src/lib/scoreWalk'
import { SIGNAL_CUT_ACTION, SIGNAL_CUT_STRONG } from '../src/lib/signalCuts'

const SRC = join(__dirname, '..', 'src')
const read = (...parts: string[]) => readFileSync(join(SRC, ...parts), 'utf8')
const plain = (s: string) => s.replace(/−/g, '-')

/* ── the note ────────────────────────────────────────────────────────────── */

/** Which of the run's own passages each line of the note is taken from. */
const PASSAGE: Record<string, { text: string; cites: string[] }> = {
  verdict: { text: a.ai!.verdictRationale, cites: a.ai!.evidenceLinks.verdict_rationale as string[] },
  score: { text: a.ai!.verdictRationale, cites: a.ai!.evidenceLinks.verdict_rationale as string[] },
  macro: { text: a.ai!.verdictRationale, cites: a.ai!.evidenceLinks.verdict_rationale as string[] },
  bull: { text: a.ai!.bullCase, cites: a.ai!.evidenceLinks.bull_case as string[] },
  target: { text: a.ai!.keyRisks[1], cites: (a.ai!.evidenceLinks.key_risks as string[][])[1] },
  valuation: { text: a.ai!.keyRisks[2], cites: (a.ai!.evidenceLinks.key_risks as string[][])[2] },
  news: { text: a.ai!.thingsToWatch[1], cites: (a.ai!.evidenceLinks.things_to_watch as string[][])[1] },
  risk: { text: a.ai!.riskReasoning, cites: a.ai!.evidenceLinks.risk_reasoning as string[] },
}

test('every line of the note is the run’s own sentence, word for word', () => {
  for (const line of LINES.filter((l) => !l.withheld)) {
    const said = plain(line.pieces.map((p) => p.text).join(''))
    assert.ok(said.length > 10, `${line.key} is empty`)
    assert.ok(PASSAGE[line.key].text.includes(said), `${line.key}: “${said}” is not in the recorded passage`)
  }
})

test('every fact is quoted once, and by a line the run cited it for', () => {
  const quoted = LINES.flatMap((l) => l.facts)
  assert.deepEqual([...quoted].sort(), FACTS.map((f) => f.id).sort())
  assert.equal(new Set(quoted).size, quoted.length)
  for (const f of FACTS) {
    const line = LINES[LINE_OF[f.id]]
    assert.ok(PASSAGE[line.key].cites.includes(f.id), `${line.key} does not cite ${f.id}`)
  }
})

test('every figure the note quotes is the stored value', () => {
  for (const f of FACTS) assert.ok(agrees(f.id), `${f.id} does not match what the run stored`)
  assert.equal(MATCHED, FACTS.length)
})

test('every fact belongs to a source the run names', () => {
  for (const s of SOURCES) {
    assert.ok(s.name && s.note && !s.note.includes('—'), `${s.key} has no name or note`)
    assert.ok(FACTS.some((f) => f.source === s.key), `${s.key} has no facts`)
  }
  for (const f of FACTS) assert.ok(SOURCES.some((s) => s.key === f.source), f.id)
})

test('a line is shown as withheld only if the run withheld it', () => {
  const dropped = new Set(a.ai!.validation!.droppedSections)
  for (const line of LINES.filter((l) => l.withheld)) assert.ok(dropped.has(`${line.key}_case`), line.key)
})

/* ── one number ──────────────────────────────────────────────────────────── */

test('the parts of the average come to what the run stored', () => {
  assert.equal(PARTS.length, 5)
  assert.ok(AVERAGE_AGREES)
  assert.ok(SQUASH_AGREES)
})

test('each part’s weight is the one the run’s own contribution was made with', () => {
  const q = a.quant!
  for (const p of PARTS) {
    const worked = q.macroGate * q.weightsUsed.momentum * (p.counts / COUNT_SUM) * p.score
    const recorded = q.factors.find((f) => f.name === p.key)!.contribution
    assert.ok(Math.abs(worked - recorded) < 0.00006, `${p.key}: ${worked} against ${recorded}`)
  }
})

test('the day ruler holds every price the run had, and the gap is the measurement left out', () => {
  assert.ok(DAYS > WINDOW)
  assert.ok(SHORT_BY > 0, 'nothing is short, so the page may not say something is')
  assert.equal(DAYS + SHORT_BY, DAYS_FOR_12_MONTHS)
  assert.equal(a.quant!.factors.some((f) => f.name === 'r12_1'), false)
})

/* ── the score ───────────────────────────────────────────────────────────── */

test('the walk adds up to the run’s score and stops in the zone the run named', () => {
  const q = a.quant!
  const steps = FAMILY_ORDER.flatMap((family) => q.factors.filter((f) => f.family === family))
    .map((f) => ({ key: f.name, label: f.name, value: f.contribution }))
  assert.equal(steps.length, q.factors.length, 'a factor has a family the page does not list')
  const w = layWalk(steps, q.rawScore)
  assert.ok(Math.abs(w.added - q.rawScore) <= steps.length * 0.00005)
  assert.equal(zoneOf(q.rawScore), a.verdict.toLowerCase().replace(/ /g, '-'))
})

test('the axis always shows where the score stopped, and what it would take to go further', () => {
  for (const total of [-0.6, -0.4, -0.2, -0.15, -0.05, 0, 0.1, 0.15, 0.2071, 0.4, 0.7]) {
    const w = layWalk([{ key: 'one', label: 'one', value: total }], total)
    assert.ok(w.lo < Math.min(0, total) && w.hi > Math.max(0, total), String(total))
    assert.ok(w.zones.some((z) => z.key === zoneOf(total)), `${total}: its own zone is off the axis`)
    for (const p of [w.at(total), w.at(0), ...w.cuts.map(w.at)]) assert.ok(p >= 0 && p <= 100)
  }
  assert.equal(zoneOf(0.15), 'buy')
  assert.equal(zoneOf(0.1499), 'hold')
  assert.equal(zoneOf(-0.15), 'sell')
  assert.equal(zoneOf(0.4), 'strong-buy')
  assert.equal(zoneOf(-0.4), 'strong-sell')
})

/* ── what is missing ─────────────────────────────────────────────────────── */

test('every withheld passage has a plain name, and every input is accounted for', () => {
  const source = read('components', 'marketing', 'LeftOut.tsx')
  const withheld = a.ai!.validation!.droppedSections.filter((d) => !d.endsWith('.replaced_by_engine'))
  for (const d of withheld) assert.match(source, new RegExp(`(^|[\\s'])${d.replace('.', '\\.')}'?: '`, 'm'), `${d} has no plain name`)
  const inputs = a.provenance!.inputs
  assert.equal(inputs.filter((i) => i.health === 'ok').length, a.provenance!.summary.ok)
  assert.equal(inputs.length, a.provenance!.summary.total)
})

/* ── held to the engine ──────────────────────────────────────────────────── */

// The dashboard is also deployed on its own, without the engine beside it.
const ENGINE = join(__dirname, '..', '..', 'src', 'scoring', 'engine.py')
test('the weights and cut points on the page are the engine’s', { skip: !existsSync(ENGINE) }, () => {
  const py = readFileSync(ENGINE, 'utf8')
  const block = /MOMENTUM_MEMBER_WEIGHTS = \{([^}]*)\}/.exec(py)?.[1] ?? ''
  const weights = Object.fromEntries([...block.matchAll(/"(\w+)":\s*([\d.]+)/g)].map((m) => [m[1], Number(m[2])]))
  assert.deepEqual(COUNTS, weights)
  const constant = (name: string) => Number(new RegExp(`^${name} = ([\\d.]+)`, 'm').exec(py)?.[1])
  assert.equal(SIGNAL_CUT_ACTION, constant('CUT_ACTION'))
  assert.equal(SIGNAL_CUT_STRONG, constant('CUT_STRONG'))
})

/* ── the two tables drawn by hand ────────────────────────────────────────── */

test('the hand-set tables have a cell for every column', () => {
  const number = read('components', 'marketing', 'OneNumber.tsx')
  const calc = /<table className="calc">([\s\S]*?)<\/table>/.exec(number)?.[1] ?? ''
  const rows = calc.split('<tr').slice(1).map((r) => (r.match(/<t[hd][\s>]/g) ?? []).length)
  assert.deepEqual(rows, [4, 4, 4, 4])
  const page = read('app', '(site)', 'page.tsx')
  const plans = /<table className="lp-plans">([\s\S]*?)<\/table>/.exec(page)?.[1] ?? ''
  const cells = plans.split('<tr').slice(1).map((r) => (r.match(/<t[hd][\s>/]/g) ?? []).length)
  assert.deepEqual(cells, [3, 3, 3, 3])
})

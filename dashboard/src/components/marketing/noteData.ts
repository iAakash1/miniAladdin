/**
 * The hero's figure, as data: sentences from the recorded run, each joined to
 * the stored facts it quotes and to the source those facts came from.
 *
 * Nothing here is typed in by hand except which sentences to show and what to
 * call each fact. The sentences, the values and the counts are all read out of
 * the recorded run, so the figure cannot say anything the run did not.
 * `tests/audit-note.test.ts` checks the joins: every quoted figure must appear
 * in its sentence, match the stored value, and be one the run itself cited.
 */

import { formatDay } from '@/lib/quantity'

import { recordedAnalysis as a } from './recordedRun'

/** Where a group of facts came from. */
export type SourceKey = 'engine' | 'price' | 'statements' | 'targets' | 'news' | 'macro'

export interface Fact {
  id: string
  source: SourceKey
  label: string
  value: string
}

export interface Source {
  key: SourceKey
  name: string
  note: string
}

/** A run of plain text, or a figure that quotes a stored fact. */
export interface Piece {
  text: string
  fact?: string
}

export interface NoteLine {
  key: string
  /** What this line is for, in a word. */
  kind: string
  pieces: Piece[]
  facts: string[]
  /** The writer's section failed the check, so the run withheld it. */
  withheld?: boolean
}

/** Typographic minus, so a negative figure is not set with a hyphen. */
const minus = (s: string) => s.replace(/(^|[\s(])-(?=\d)/g, '$1−')

const stored = new Map((a.ai?.evidence ?? []).map((e) => [e.id, e.value]))
const num = (id: string) => Number(stored.get(id))
const word = (id: string) => {
  const s = String(stored.get(id) ?? '—').toLowerCase()
  return s.charAt(0).toUpperCase() + s.slice(1)
}
const pct = (id: string, digits: number) => minus(`${(num(id) * 100).toFixed(digits)}%`)
const usd = (id: string) => `$${num(id).toFixed(2)}`

/** Grouped by source, in the order the figure lists them. */
export const FACTS: Fact[] = [
  { id: 'decision.verdict', source: 'engine', label: 'Signal', value: word('decision.verdict') },
  { id: 'decision.confidence', source: 'engine', label: 'Confidence', value: `${num('decision.confidence')}%` },
  { id: 'decision.risk', source: 'engine', label: 'Risk', value: word('decision.risk') },
  { id: 'quant.raw_score', source: 'engine', label: 'Total score', value: num('quant.raw_score').toFixed(4) },
  { id: 'quant.momentum_score', source: 'engine', label: 'Momentum', value: num('quant.momentum_score').toFixed(4) },
  { id: 'quant.quality_score', source: 'engine', label: 'Quality', value: num('quant.quality_score').toFixed(4) },
  { id: 'quant.fundamental_score', source: 'engine', label: 'Fundamentals', value: minus(num('quant.fundamental_score').toFixed(4)) },
  { id: 'technical.current_price', source: 'price', label: 'Price', value: usd('technical.current_price') },
  { id: 'technical.return_21d', source: 'price', label: '21-day return', value: pct('technical.return_21d', 2) },
  { id: 'technical.sharpe_ratio', source: 'price', label: 'Sharpe ratio', value: num('technical.sharpe_ratio').toFixed(4) },
  { id: 'technical.volatility', source: 'price', label: 'Volatility', value: pct('technical.volatility', 2) },
  { id: 'technical.max_drawdown', source: 'price', label: 'Largest fall', value: pct('technical.max_drawdown', 2) },
  { id: 'technical.pe_ratio', source: 'statements', label: 'P/E ratio', value: num('technical.pe_ratio').toFixed(2) },
  { id: 'technical.forward_pe', source: 'statements', label: 'Forward P/E', value: num('technical.forward_pe').toFixed(2) },
  { id: 'technical.analyst_target', source: 'targets', label: 'Analyst target', value: usd('technical.analyst_target') },
  { id: 'sentiment.dominant_label', source: 'news', label: 'News tone', value: word('sentiment.dominant_label') },
  { id: 'sentiment.average_score', source: 'news', label: 'Tone score', value: num('sentiment.average_score').toFixed(2) },
  { id: 'sentiment.headline_count', source: 'news', label: 'Headlines read', value: String(num('sentiment.headline_count')) },
  { id: 'macro.status', source: 'macro', label: 'Economy', value: word('macro.status') },
  { id: 'macro.risk_multiplier', source: 'macro', label: 'Risk multiplier', value: num('macro.risk_multiplier').toFixed(1) },
]

const VENDOR: Record<string, string> = {
  yfinance: 'Yahoo Finance', alpha_vantage: 'Alpha Vantage', sec: 'SEC EDGAR', fred: 'FRED',
}
const input = (label: string) => a.provenance?.inputs.find((i) => i.label === label)
const vendors = (label: string) => (input(label)?.source ?? '')
  .split(',').map((v) => v.trim()).filter(Boolean).map((v) => VENDOR[v] ?? v).join(', ')
const count = (label: string, of: RegExp) => of.exec(input(label)?.detail ?? '')?.[1] ?? '—'

export const SOURCES: Source[] = [
  { key: 'engine', name: 'Scoring engine', note: `Fixed rules, ${(a.quant?.modelVersion ?? '').replace('scoring-', '')}. No AI.` },
  { key: 'price', name: vendors('Daily price history'), note: `${count('Daily price history', /(\d+) daily bars/)} daily prices` },
  { key: 'statements', name: vendors('Reported statements'), note: 'Reported statements' },
  { key: 'targets', name: vendors('Analyst targets'), note: 'Analyst consensus' },
  { key: 'news', name: vendors('News & headlines'), note: `${count('News & headlines', /(\d+) unique/)} headlines` },
  { key: 'macro', name: VENDOR[a.macro?.source ?? ''] ?? 'FRED', note: `Read ${formatDay(a.macro?.observationDates?.yield_spread)}` },
]

/** The nth sentence of a recorded passage. */
const sentence = (passage: string | undefined, n: number) => (passage ?? '').split(/(?<=\.)\s+(?=[A-Z])/)[n] ?? ''

/** Split a sentence at the figures it quotes, in the order they appear. */
function join(key: string, kind: string, text: string, quotes: Array<[quoted: string, fact: string]>): NoteLine {
  const pieces: Piece[] = []
  let rest = text
  for (const [quoted, fact] of quotes) {
    const at = rest.indexOf(quoted)
    if (at < 0) continue
    if (at > 0) pieces.push({ text: minus(rest.slice(0, at)) })
    pieces.push({ text: minus(quoted), fact })
    rest = rest.slice(at + quoted.length)
  }
  if (rest) pieces.push({ text: minus(rest) })
  return { key, kind, pieces, facts: pieces.flatMap((p) => (p.fact ? [p.fact] : [])) }
}

const ai = a.ai

export const LINES: NoteLine[] = [
  join('verdict', 'Signal', sentence(ai?.verdictRationale, 0), [
    ['Buy', 'decision.verdict'], ['53%', 'decision.confidence'], ['MEDIUM', 'decision.risk'],
  ]),
  join('score', 'Why', sentence(ai?.verdictRationale, 1), [
    ['0.21', 'quant.raw_score'], ['0.4005', 'quant.momentum_score'],
    ['0.3812', 'quant.quality_score'], ['-0.0481', 'quant.fundamental_score'],
  ]),
  join('macro', 'Why', sentence(ai?.verdictRationale, 2), [
    ['STABLE', 'macro.status'], ['1.0', 'macro.risk_multiplier'],
  ]),
  join('bull', 'For', sentence(ai?.bullCase, 2), [
    ['8.6%', 'technical.return_21d'], ['3.01', 'technical.sharpe_ratio'],
  ]),
  join('target', 'Against', ai?.keyRisks[1] ?? '', [
    ['337.02', 'technical.current_price'], ['328.22', 'technical.analyst_target'],
  ]),
  join('valuation', 'Against', ai?.keyRisks[2] ?? '', [
    ['38.92', 'technical.pe_ratio'], ['35.46', 'technical.forward_pe'],
  ]),
  { key: 'bear', kind: 'Bear case', pieces: [], facts: [], withheld: true },
  join('news', 'Watch', ai?.thingsToWatch[1] ?? '', [
    ['Neutral', 'sentiment.dominant_label'], ['0.08', 'sentiment.average_score'], ['50', 'sentiment.headline_count'],
  ]),
  join('risk', 'Risk', sentence(ai?.riskReasoning, 2), [
    ['28.89%', 'technical.volatility'], ['-11.05%', 'technical.max_drawdown'],
  ]),
]

/** Which line quotes a fact. Each fact in the figure is quoted once. */
export const LINE_OF: Record<string, number> = Object.fromEntries(
  LINES.flatMap((line, i) => line.facts.map((f) => [f, i])),
)

/** The words a line uses for a fact, exactly as the sentence has them. */
const QUOTED: Record<string, string> = Object.fromEntries(
  LINES.flatMap((line) => line.pieces.flatMap((p) => (p.fact ? [[p.fact, p.text]] : []))),
)

/**
 * Whether the figure a sentence quotes is the stored value, at the precision it
 * was quoted to. This is what a tick claims, so it is worked out, not assumed.
 */
export function agrees(id: string): boolean {
  const quoted = QUOTED[id]
  const item = a.ai?.evidence.find((e) => e.id === id)
  if (quoted === undefined || !item) return false
  if (typeof item.value !== 'number') return String(item.value).toLowerCase() === quoted.toLowerCase()
  const plain = quoted.replace('−', '-').replace(/[%$,]/g, '')
  const digits = plain.split('.')[1]?.length ?? 0
  // A share is stored as 0.086 and quoted as 8.6%; a percentage is stored as 53.
  const value = quoted.endsWith('%') && item.unit !== 'percent' ? item.value * 100 : item.value
  return Number(value.toFixed(digits)) === Number(plain)
}

/** How many of the figure's quotes pass that check. */
export const MATCHED = FACTS.filter((f) => agrees(f.id)).length

/** Lines of the headline above the figure; the note is numbered on from them. */
export const HEADLINE = ['Research you', 'can audit,', 'line by line.']

/**
 * One figure from the recorded note, taken apart until only daily prices are
 * left: the momentum score, 0.4005.
 *
 * The parts are the run's own. What is worked out here is only what the engine
 * says it does with them (average them, with these weights), so the answer can
 * be compared with the one the run stored. `tests/audit-note.test.ts` holds the
 * weights to the engine's source and to the contributions the run recorded.
 */

import { recordedAnalysis as a } from './recordedRun'

export interface Part {
  key: string
  label: string
  score: number
  /** How many times it counts in the average. */
  counts: number
  product: number
}

/** MOMENTUM_MEMBER_WEIGHTS in src/scoring/engine.py. */
export const COUNTS: Record<string, number> = {
  r12_1: 2, r63: 1, r21: 0.5, vol_confirm: 1, high52_prox: 1, rel21_vs_spy: 1,
}

const PLAIN: Record<string, string> = {
  r63: 'Price change over 63 trading days',
  r21: 'Price change over 21 trading days',
  vol_confirm: 'Trading volume behind the move',
  high52_prox: 'Closeness to the 52‑week high',
  rel21_vs_spy: '21 days compared with the S&P 500',
}

const members = (a.quant?.factors ?? []).filter((f) => f.family === 'momentum' && f.score !== null)

export const PARTS: Part[] = members.map((f) => ({
  key: f.name,
  label: PLAIN[f.name] ?? f.name,
  score: f.score as number,
  counts: COUNTS[f.name] ?? 1,
  product: (f.score as number) * (COUNTS[f.name] ?? 1),
}))

export const COUNT_SUM = PARTS.reduce((s, p) => s + p.counts, 0)
export const PRODUCT_SUM = PARTS.reduce((s, p) => s + p.product, 0)
export const AVERAGE = PRODUCT_SUM / COUNT_SUM

/** The score the run stored, which the average above has to come to. */
export const STORED = a.quant?.momentumScore ?? Number.NaN
export const AVERAGE_AGREES = AVERAGE.toFixed(4) === STORED.toFixed(4)

/** The part that is followed further down. */
const first = members.find((f) => f.name === 'r63')
export const CHANGE = first?.value ?? Number.NaN
export const TIMES = first?.z ?? Number.NaN
export const SCORE = first?.score ?? Number.NaN
export const SQUASHED = Math.tanh(TIMES / 2)
/** The multiple is stored to three decimals, so that is what can be compared. */
export const SQUASH_AGREES = SQUASHED.toFixed(3) === SCORE.toFixed(3)

const history = a.provenance?.inputs.find((i) => i.label === 'Daily price history')
const check = a.provenance?.inputs.find((i) => i.label === 'Series integrity')

/** Daily prices the run had, and the days the followed part reads. */
export const DAYS = Number(/(\d+) daily bars/.exec(history?.detail ?? '')?.[1] ?? 0)
export const WINDOW = 63
/** 231 days, skipping the latest 21, needs one more price than their sum. */
export const DAYS_FOR_12_MONTHS = 231 + 21 + 1
export const SHORT_BY = DAYS_FOR_12_MONTHS - DAYS

/** Only one vendor returned a price history, so there was nothing to compare. */
export const SINGLE_SOURCE = /only one vendor/.test(check?.detail ?? '')

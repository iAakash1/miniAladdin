/**
 * The path a score takes from zero, one contribution at a time.
 *
 * The engine's score is a plain sum: each measurement adds or subtracts a
 * little, and where the running total stops decides the signal. This module
 * lays that sum out along an axis. It computes nothing the engine did not: the
 * contributions and the total are the run's own, and the sum is only added up
 * again so the two can be compared.
 */

import { SIGNAL_CUT_ACTION, SIGNAL_CUT_STRONG } from './signalCuts'

export interface WalkStep {
  key: string
  label: string
  /** A second, quieter word: the family a factor belongs to, or its weight. */
  note?: string
  value: number
}

export interface PlacedStep extends WalkStep {
  from: number
  to: number
}

export interface Zone {
  key: string
  label: string
  from: number
  to: number
}

export interface Walk {
  steps: PlacedStep[]
  /** The contributions, added up again here. */
  added: number
  lo: number
  hi: number
  /** Percentage along the axis. */
  at: (v: number) => number
  zones: Zone[]
  cuts: number[]
}

const ZONES: Zone[] = [
  { key: 'strong-sell', label: 'Strong Sell', from: -Infinity, to: -SIGNAL_CUT_STRONG },
  { key: 'sell', label: 'Sell', from: -SIGNAL_CUT_STRONG, to: -SIGNAL_CUT_ACTION },
  { key: 'hold', label: 'Hold', from: -SIGNAL_CUT_ACTION, to: SIGNAL_CUT_ACTION },
  { key: 'buy', label: 'Buy', from: SIGNAL_CUT_ACTION, to: SIGNAL_CUT_STRONG },
  { key: 'strong-buy', label: 'Strong Buy', from: SIGNAL_CUT_STRONG, to: Infinity },
]

/** The zone a score falls in, with the engine's own boundary rules. */
export function zoneOf(score: number): Zone['key'] {
  if (score >= SIGNAL_CUT_STRONG) return 'strong-buy'
  if (score >= SIGNAL_CUT_ACTION) return 'buy'
  if (score <= -SIGNAL_CUT_STRONG) return 'strong-sell'
  if (score <= -SIGNAL_CUT_ACTION) return 'sell'
  return 'hold'
}

/**
 * Lay the steps out. The axis always shows the Hold band and the cut beyond
 * the score, so a reader can see both what it cleared and what it did not.
 */
export function layWalk(steps: WalkStep[], total: number): Walk {
  let run = 0
  const placed = steps.map((s) => {
    const from = run
    run += s.value
    return { ...s, from, to: run }
  })
  const reach = [0, total, ...placed.map((s) => s.to)]
  // Room past the last cut for the name of what lies beyond it.
  const room = 0.12
  let lo = Math.min(Math.min(...reach) - 0.04, -SIGNAL_CUT_ACTION - room)
  let hi = Math.max(Math.max(...reach) + 0.04, SIGNAL_CUT_ACTION + room)
  if (total >= SIGNAL_CUT_ACTION) hi = Math.max(hi, SIGNAL_CUT_STRONG + room)
  if (total <= -SIGNAL_CUT_ACTION) lo = Math.min(lo, -SIGNAL_CUT_STRONG - room)
  const span = hi - lo
  const at = (v: number) => ((Math.max(lo, Math.min(hi, v)) - lo) / span) * 100
  return {
    steps: placed,
    added: run,
    lo,
    hi,
    at,
    zones: ZONES.filter((z) => z.to > lo && z.from < hi),
    cuts: [-SIGNAL_CUT_STRONG, -SIGNAL_CUT_ACTION, SIGNAL_CUT_ACTION, SIGNAL_CUT_STRONG].filter((c) => c > lo && c < hi),
  }
}

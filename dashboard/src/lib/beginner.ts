'use client'

/*
 * Turning the engine's output into sentences, without turning it into advice.
 *
 * Everything here is presentation. No number is computed, adjusted or
 * re-derived — a Beginner reader and an Advanced reader are looking at the
 * same scorecard, and the only difference is how much of it is drawn.
 *
 * Three phrasings are load-bearing and are the reason this file exists rather
 * than the strings living inline:
 *
 *   - a signal is the model's, never the reader's ("OmniSignal model signal:
 *     BUY", never "you should buy")
 *   - confidence describes the evidence, never the outcome ("analysis
 *     confidence 78/100", never "78% chance of a gain")
 *   - risk describes exposure, never a probability of loss
 *
 * The first two are the difference between an educational research tool and
 * an unlicensed investment recommendation, and they are easy to lose one
 * careless label at a time.
 */

import { SIGNAL_CUT_ACTION, SIGNAL_CUT_STRONG } from './signalCuts'
import { FACTOR_GLOSSARY, FACTOR_NAMES, type FactorKey } from '@/lib/factorGlossary'
import type { QuantFactor } from '@/lib/types'

export interface Reason {
  key: string
  label: string
  detail: string
  contribution: number
}

/** Plain-language name for a factor, falling back to the engine's own key.
 *  The fallback is deliberate: a factor the glossary has not documented yet
 *  is still shown under its real name rather than hidden, because hiding it
 *  would silently drop a reason that moved the score. */
function describe(name: string): { label: string; detail: string } {
  const entry = FACTOR_GLOSSARY[name as FactorKey]
  return {
    label: FACTOR_NAMES[name] ?? name.replace(/_/g, ' '),
    detail: entry?.short ?? 'A factor in the scoring engine.',
  }
}

/**
 * The strongest factors for and against, taken from what the engine weighted.
 *
 * Derived from actual contributions, never from a phrase bank: a reason a
 * reader cannot trace back to a factor row is a reason we invented. If the
 * engine scored nothing, this returns nothing rather than filling the space.
 */
export function reasons(factors: QuantFactor[] | undefined, limit = 3): {
  positive: Reason[]
  cautious: Reason[]
} {
  const scored = (factors ?? []).filter(
    (f) => f.score !== null && Number.isFinite(f.contribution),
  )
  const toReason = (f: QuantFactor): Reason => ({
    key: f.name,
    ...describe(f.name),
    contribution: f.contribution,
  })
  return {
    positive: scored
      .filter((f) => f.contribution > 0)
      .sort((a, b) => b.contribution - a.contribution)
      .slice(0, limit)
      .map(toReason),
    cautious: scored
      .filter((f) => f.contribution < 0)
      .sort((a, b) => a.contribution - b.contribution)
      .slice(0, limit)
      .map(toReason),
  }
}

/**
 * What would have to change for the conclusion to change.
 *
 * Built from the factors actually carrying the verdict — if momentum is what
 * is holding a Buy up, momentum deteriorating is what would undermine it.
 * Nothing here predicts an event or names a date: those would be claims about
 * the future, and the evidence contains none.
 */
export function whatCouldChange(
  factors: QuantFactor[] | undefined,
  verdict: string | null,
): string[] {
  const { positive, cautious } = reasons(factors, 2)
  const out: string[] = []
  const bullish = (verdict ?? '').toLowerCase().includes('buy')

  for (const r of positive) {
    out.push(
      bullish
        ? `${r.label} weakening would remove the main support for this signal.`
        : `${r.label} strengthening further could start to outweigh the concerns.`,
    )
  }
  for (const r of cautious) {
    out.push(
      bullish
        ? `${r.label} deteriorating further would start to outweigh the support.`
        : `${r.label} recovering would remove one of the main concerns.`,
    )
  }
  out.push('A shift in the macro regime changes the gate applied to every signal.')
  return out.slice(0, 4)
}

/** One sentence on what a risk band means — exposure, never a probability. */
export function explainRisk(level: string | null, score: number | null): string {
  if (!level) {
    return 'Risk could not be measured for this security, which is not the same as it being low.'
  }
  const suffix = score === null ? '' : ` The model scores it ${score} out of 100.`
  switch (level.toUpperCase()) {
    case 'LOW':
      return `Low risk means volatility, drawdown and market sensitivity are all modest relative to the rest of the universe.${suffix}`
    case 'HIGH':
      return `High risk means this security carries notably more volatility, drawdown or market sensitivity than most of the universe.${suffix}`
    default:
      return `Medium risk means there is meaningful volatility or market sensitivity here, but it is not among the highest in the universe.${suffix}`
  }
}

/**
 * One sentence on what an analysis-confidence number means.
 *
 * Never a probability of profit. Confidence here measures how complete and
 * how internally consistent the evidence was — a high reading on a security
 * that then falls is not a contradiction, because the number was never a
 * forecast.
 */
export function explainConfidence(confidence: number | null): string {
  if (confidence === null) {
    return 'Analysis confidence could not be computed for this security.'
  }
  if (confidence >= 60) {
    return 'Most of the evidence is present, current and broadly agrees. This describes the evidence, not the likelihood of a gain.'
  }
  if (confidence >= 40) {
    return 'The evidence is reasonably complete but the factors disagree in places. This describes the evidence, not the likelihood of a gain.'
  }
  return 'Evidence is incomplete or the factors disagree materially, so the model is unsure. This describes the evidence, not the likelihood of a loss.'
}

/** Data completeness, stated as coverage rather than as accuracy. */
export function explainCompleteness(completeness: number | null): string {
  if (completeness === null) return 'Data coverage is unknown for this security.'
  const pct = Math.round(completeness * 100)
  return `${pct}% of the factors the model can compute had the data they needed. This is coverage, not accuracy.`
}

/** "OmniSignal model signal: Buy" — the model's statement, attributed. */
export function signalSentence(verdict: string | null): string {
  return verdict
    ? `OmniSignal model signal: ${verdict}.`
    : 'OmniSignal could not produce a signal for this security.'
}

export const DISCLAIMER =
  'An educational quantitative signal, not personalised investment advice.'

/* ── why isn't this stronger ───────────────────────────────────────────────
 *
 * "Momentum and quality are supportive, but valuation subtracts 0.61 points
 * and macro risk reduces confidence" — the boundary a reader actually wants
 * explained, using the one identity that makes the arithmetic checkable:
 * every factor's `contribution` sums exactly to `raw_score` (see the engine
 * comment at src/scoring/engine.py's Factor.contribution — "sums (post-gate)
 * to raw_score"). Nothing here is a second computation of the score; it is
 * the same numbers the score is made of, sorted and framed as a distance.
 *
 * The two cut points are copied, not imported, because the frontend and the
 * scoring engine are two different languages with no shared build step.
 * tests/test_decision_invariance.py pins the Python values so a change there
 * fails a test rather than silently drifting from this file.
 */
export { SIGNAL_CUT_ACTION, SIGNAL_CUT_STRONG }

export interface SignalBoundary {
  score: number
  /** The next verdict up in strength, and the raw-score distance to it.
   *  `null` when already at the top of the scale (Strong Buy) or the bottom
   *  (Strong Sell) — there is no stronger verdict to explain a distance to. */
  next: { verdict: string; distance: number } | null
  /** Factors currently pulling the score up, strongest first. */
  supporting: Reason[]
  /** Factors currently pulling the score down, strongest first. */
  subtracting: Reason[]
}

/** One boundary above the current verdict, in the direction the score is
 *  already leaning — a Hold at +0.05 is asked "what's short of Buy", not
 *  "what's short of Strong Sell". Bearish and exactly-zero scores read the
 *  same way, mirrored: the next boundary in the bearish direction. */
function nextBoundary(score: number): { verdict: string; distance: number } | null {
  if (score >= 0) {
    if (score >= SIGNAL_CUT_STRONG) return null
    if (score >= SIGNAL_CUT_ACTION) return { verdict: 'Strong Buy', distance: SIGNAL_CUT_STRONG - score }
    return { verdict: 'Buy', distance: SIGNAL_CUT_ACTION - score }
  }
  if (score <= -SIGNAL_CUT_STRONG) return null
  // The bearish mirror of the bullish branch above, and the sign is the part
  // worth being careful about: reaching further into Sell territory means the
  // score becomes MORE negative, so "distance" is score minus the (more
  // negative) target, not target minus score — target minus score would be
  // negative here and a caller rendering it as "N points to go" would show a
  // negative number of points.
  if (score <= -SIGNAL_CUT_ACTION) return { verdict: 'Strong Sell', distance: score - -SIGNAL_CUT_STRONG }
  return { verdict: 'Sell', distance: score - -SIGNAL_CUT_ACTION }
}

export function signalBoundary(
  factors: QuantFactor[] | undefined, rawScore: number | null,
): SignalBoundary | null {
  if (rawScore === null || !Number.isFinite(rawScore)) return null
  const { positive, cautious } = reasons(factors, 3)
  return {
    score: rawScore,
    next: nextBoundary(rawScore),
    supporting: positive,
    subtracting: cautious,
  }
}

/** One deterministic sentence — "Momentum and quality are supportive, but
 *  valuation subtracts 0.61 points" — built from the same objects the panel
 *  renders, not a separate summary of them. `null` when there is nothing on
 *  one side to contrast (a score with only supporters, or only detractors,
 *  is not "why isn't this stronger", it is just "why is this what it is",
 *  which the existing "Why the model likes it" panel already covers). */
export function whyNotStronger(boundary: SignalBoundary | null): string | null {
  if (!boundary || !boundary.supporting.length || !boundary.subtracting.length) return null
  // A name keeps its own capitals (SPY, RSI, P/E) and loses only the one that
  // starts a sentence, which the first name in the list still needs.
  const inline = (label: string) => (/^[A-Z][a-z]/.test(label) ? label[0].toLowerCase() + label.slice(1) : label)
  const support = boundary.supporting.map((r, i) => (i ? inline(r.label) : r.label))
  const supportPhrase = support.length > 1
    ? `${support.slice(0, -1).join(', ')} and ${support[support.length - 1]}`
    : support[0]
  const top = boundary.subtracting[0]
  const points = Math.abs(top.contribution).toFixed(2)
  const rest = boundary.subtracting.slice(1, 2)
  const restPhrase = rest.length ? `, and ${inline(rest[0].label)} weighs on it further` : ''
  return `${supportPhrase} ${support.length > 1 ? 'are' : 'is'} supportive, but `
    + `${inline(top.label)} subtracts ${points} points${restPhrase}.`
}

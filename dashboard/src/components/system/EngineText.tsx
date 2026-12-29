import { Fragment } from 'react'

import { capitalised } from '@/lib/text'

/** An identifier inside a sentence: a file such as docs/HOLDOUT_CONTRACT.md,
 *  a field such as inner_cv_scheme or fwd_rank_21, a dotted one such as
 *  pandas.merge_asof, or a protocol name such as MODEL-LAB. */
const IDENT = /((?:\b[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_-]+\.[a-z]{1,5}\b|\b[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)*(?:_[a-z0-9]+)+(?:\.[a-z][a-z0-9_]*)*\b|\b[A-Z]+(?:-[A-Z]+)+\b)/

/** States the engine writes in capitals for emphasis. Inside a sentence they
 *  read as shouting, so they are set in lower case like any other word. */
const SHOUTED = /\b(DEVELOPMENT|PRODUCTION|CANDIDATE|UNQUANTIFIED|PARTIAL|EXPERIMENTAL|VALIDATED|INVALID|FAILED|RANK|RETURN|STABLE|ELEVATED|STRESSED|CRISIS|NEUTRAL|BULLISH|BEARISH|POSITIVE|NEGATIVE|MODERATE|HIGH|BUY|SELL|HOLD|STRONG|WEAK|COMPLETE|PENDING|READY|DEGRADED|BLOCKED|MISSING|STALE|NOT|NO|ONE|APPLICABLE|ASSUMED|VOID|INSUFFICIENT|EVIDENCE|RECORDED|PREDICTION|HOLDOUT|LOCKED|NULL)\b/g
// LOW is also a ticker (Lowe's), so it is lowered only where it reads as a
// level: before what it grades ("LOW risk") or after a verb ("is LOW").
const LEVEL = /\bLOW\b(?=\s+(?:risk|volatility|confidence|conviction|uncertainty|liquidity)\b)|(?<=\b(?:is|was|are|were|remains|stays)\s)LOW\b/g

/**
 * A sentence the engine wrote, as a person reads it: a capital at the front
 * (unless it opens with an identifier, which keeps its spelling), and anything
 * in backticks, or any identifier it names, set in the code face so it reads
 * as a name rather than as a misspelt word.
 */
/** A float printed at full machine precision, -0.2466730604817871, rounded
 *  to the four places every other figure on the page carries. */
const RAW_FLOAT = /-?\b\d+\.\d{5,}\b/g

/** "1029 zero-skill configuration(s)" and "1 rebalance period(s)": the count
 *  is right there, so the noun can agree with it. */
const COUNTED_PLURAL = /\b(\d[\d,]*)((?:\s+[A-Za-z-]+){0,2}?\s+)([A-Za-z]+)\(s\)/g
const OPTIONAL_PLURAL = /\b([A-Za-z]+)\(s\)/g

/** The sentence as EngineText shows it, as plain text: for a title
 *  attribute or anything else that has to say exactly what the cell says. */
export function engineSentence(text: string): string {
  return capitalised(text
    .replace(SHOUTED, (word) => word.toLowerCase())
    .replace(LEVEL, 'low')
    .replace(RAW_FLOAT, (n) => Number(n).toFixed(4))
    .replace(COUNTED_PLURAL, (_, n: string, between: string, noun: string) =>
      `${n}${between}${noun}${Number(n.replace(/,/g, '')) === 1 ? '' : 's'}`)
    .replace(OPTIONAL_PLURAL, '$1s'))
}

export default function EngineText({ text }: { text: string }) {
  const sentence = engineSentence(text)
  return (
    <>
      {sentence.split('`').map((part, i) => (i % 2
        ? <span key={i} className="sys-mono">{part}</span>
        : <Fragment key={i}>{part.split(IDENT).map((piece, j) => (j % 2
          ? <span key={j} className="sys-mono">{piece}</span>
          : piece))}</Fragment>))}
    </>
  )
}

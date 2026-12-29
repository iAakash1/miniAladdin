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

/** A count printed bare, "1029", with the separator every other figure on
 *  the page carries. Years (1900 to 2100), ids joined to a letter, a dot, a
 *  hyphen or a colon (EXP-1029, 2025-08-26), decimals and runs longer than
 *  seven digits (a configuration id) are left as written. */
const BARE_COUNT = /(?<![\w.,:/#-])\d{4,7}(?!\w|[.,]\d|[:/-]\w)/g

function grouped(digits: string): string {
  const n = Number(digits)
  if (digits.startsWith('0') || (digits.length === 4 && n >= 1900 && n <= 2100)) return digits
  return n.toLocaleString('en-US')
}

/**
 * The engine writes British English in places ("annualised turnover", "not
 * generalisable"); the page spells everything the American way. Only whole
 * words are changed: never part of an identifier (annualised_return) or a
 * file name (normalise.py).
 */
const EDGE_BEFORE = '(?<![\\w./-])'
const EDGE_AFTER = '(?![\\w]|\\.[A-Za-z])'
const ISE = new RegExp(`${EDGE_BEFORE}((?:annual|normal|standard|optim|minim|maxim|organ|recogn|real|summar|categor|priorit|util|stabil|regular|random|parameter|character|general|penal|final|capital|synthes|emphas|winsor|discret|memor|visual|initial|custom|author|neutral|harmon|serial|vector|token)i)s(e|ed|es|ing|ation|ations|er|ers|able|ability)${EDGE_AFTER}`, 'gi')
const OUR = new RegExp(`${EDGE_BEFORE}(colo|behavio|favo|neighbo|labo|hono|flavo|rumo)u(r(?:s|ed|ing|able|al|ally|ful|ite|ites|hood)?)${EDGE_AFTER}`, 'gi')
const DOUBLED_L = new RegExp(`${EDGE_BEFORE}(model|signal|label|travel|level|total|fuel|channel)l(ed|ing)${EDGE_AFTER}`, 'gi')
const WORDS: Record<string, string> = {
  centre: 'center', centres: 'centers', centred: 'centered', artefact: 'artifact', artefacts: 'artifacts',
  catalogue: 'catalog', licence: 'license', defence: 'defense', whilst: 'while', amongst: 'among',
  grey: 'gray', programme: 'program', judgement: 'judgment', ageing: 'aging', analyse: 'analyze',
  analysed: 'analyzed', analysing: 'analyzing',
}
const WORD = new RegExp(`${EDGE_BEFORE}(${Object.keys(WORDS).join('|')})${EDGE_AFTER}`, 'gi')

function american(text: string): string {
  return text
    .replace(ISE, (_, stem: string, end: string) => `${stem}${stem === stem.toUpperCase() ? 'Z' : 'z'}${end}`)
    .replace(OUR, (_, stem: string, rest: string) => `${stem}${rest}`)
    .replace(DOUBLED_L, (_, stem: string, end: string) => `${stem}${end}`)
    .replace(WORD, (word: string) => {
      const us = WORDS[word.toLowerCase()]
      return word[0] === word[0].toUpperCase() ? us.charAt(0).toUpperCase() + us.slice(1) : us
    })
}

/** "|t| ~ 3.38" and "~4.06": the engine's shorthand for about. */
const ABOUT = /~\s?(?=[-+$]?\d)/g

/** "1029 zero-skill configuration(s)" and "1 rebalance period(s)": the count
 *  is right there, so the noun can agree with it. */
const COUNTED_PLURAL = /\b(\d[\d,]*)((?:\s+[A-Za-z-]+){0,2}?\s+)([A-Za-z]+)\(s\)/g
const OPTIONAL_PLURAL = /\b([A-Za-z]+)\(s\)/g

/** The sentence as EngineText shows it, as plain text: for a title
 *  attribute or anything else that has to say exactly what the cell says. */
export function engineSentence(text: string): string {
  return capitalised(american(text)
    .replace(SHOUTED, (word) => word.toLowerCase())
    .replace(LEVEL, 'low')
    .replace(RAW_FLOAT, (n) => Number(n).toFixed(4))
    .replace(BARE_COUNT, grouped)
    .replace(ABOUT, 'about ')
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

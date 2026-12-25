import { Fragment } from 'react'

import { capitalised } from '@/lib/text'

/** An identifier inside a sentence: a field such as inner_cv_scheme or
 *  fwd_rank_21, or a protocol name such as MODEL-LAB. */
const IDENT = /(\b[a-z]+(?:_[a-z0-9]+)+\b|\b[A-Z]+(?:-[A-Z]+)+\b)/

/**
 * A sentence the engine wrote, as a person reads it: a capital at the front
 * (unless it opens with an identifier, which keeps its spelling), and anything
 * in backticks, or any identifier it names, set in the code face so it reads
 * as a name rather than as a misspelt word.
 */
export default function EngineText({ text }: { text: string }) {
  const sentence = capitalised(text)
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

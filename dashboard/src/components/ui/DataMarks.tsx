'use client'

/**
 * Small visual primitives driven entirely by values the caller already has.
 *
 * Each of these replaces a number that was being read character by character
 * with a shape that can be compared down a column at a glance. None of them
 * invent data: given nothing, they render nothing rather than a zero, an
 * empty bar or a flat line — an absent confidence is not a confidence of 0,
 * and a flat sparkline would assert a stable price that was never measured.
 */

import { useState } from 'react'

import { Badge, type Tone } from '@/components/system'
import { signalTone } from '@/lib/explore'
import { faviconFor, sourceDomain } from '@/lib/identity'

/* ── Source favicon ─────────────────────────────────────────────────────── */

/** Recognisable mark for an evidence source, from its own domain.
 *
 *  Uses the public favicon service rather than bundling provider logos,
 *  which would be both a licensing question and a maintenance burden. Falls
 *  back to the domain's first letter, so a blocked or missing icon still
 *  reads as an attributed source. */
export function SourceMark({ url, name }: { url?: string | null; name?: string | null }) {
  const [failed, setFailed] = useState(false)
  // Shared with SourceBadge and the macro cards, so a source that resolves
  // on one surface resolves identically on every other.
  const host = sourceDomain(name, url)
  const letter = (name ?? host ?? '?').trim().charAt(0).toUpperCase() || '?'

  return (
    <span className="srcmark" title={host || name || undefined} aria-hidden>
      {letter}
      {/* Intentionally not next/image: a fixed-size third-party mark that
          must be allowed to fail silently. Routing it through the optimizer
          would need a remotePatterns entry per provider and would turn a 404
          into a build-time concern. */}
      {host && !failed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className="srcmark__img"
          src={faviconFor(host, 32)}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  )
}

/* ── Confidence ─────────────────────────────────────────────────────────── */

/** Confidence as a length as well as a number.
 *
 *  Banding matches the thresholds the product already uses elsewhere for
 *  this value, so the colour agrees with the written verdict rather than
 *  introducing a second opinion. */
export function ConfidenceBar({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <span className="u-note">—</span>
  }
  const pct = Math.min(100, Math.max(0, value))
  const band = pct >= 60 ? 'high' : pct >= 40 ? 'mid' : 'low'
  return (
    <span className={`confbar confbar--${band}`}>
      <span
        className="confbar__track"
        role="img"
        aria-label={`Confidence ${Math.round(pct)} percent`}
      >
        <span className="confbar__fill" style={{ transform: `scaleX(${pct / 100})` }} />
      </span>
      <span className="num">{Math.round(pct)}%</span>
    </span>
  )
}

/* ── Trend ──────────────────────────────────────────────────────────────── */

/** Direction as a glyph, so a column of moves is legible before any digit
 *  is read. Zero is a bar rather than an arrow: a flat reading is a fact,
 *  and rounding it up to "rose" or "fell" would be an assertion. */
export function TrendMark({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null
  const dir = value > 0 ? 'up' : value < 0 ? 'down' : 'flat'
  const word = dir === 'up' ? 'rising' : dir === 'down' ? 'falling' : 'unchanged'
  return <span className={`trendmark trendmark--${dir}`} role="img" aria-label={word} />
}

/* ── Allocation ─────────────────────────────────────────────────────────── */

/** A share of a whole, drawn against the largest share present.
 *
 *  Scaled to `max` rather than to 100% because portfolio weights are rarely
 *  near 100 and a bar that never leaves its first tenth conveys nothing.
 *  The number stays alongside, so the bar adds comparison without becoming
 *  the only reading of the value. */
export function AllocBar({
  value,
  max,
}: {
  value: number | null | undefined
  max: number
}) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <span className="u-note">—</span>
  }
  const ceiling = Number.isFinite(max) && max > 0 ? max : 1
  const ratio = Math.min(1, Math.max(0, value / ceiling))
  return (
    <span className="allocbar">
      <span className="allocbar__track" role="img" aria-label={`${value.toFixed(1)} percent of portfolio`}>
        <span className="allocbar__fill" style={{ transform: `scaleX(${ratio})` }} />
      </span>
      <span className="num allocbar__num">{value.toFixed(1)}%</span>
    </span>
  )
}

/* ── Status ─────────────────────────────────────────────────────────────── */

export type StatusTone = 'pos' | 'neg' | 'warn' | 'muted' | 'accent'

const PILL_TONE: Record<StatusTone, Tone> = { pos: 'pass', neg: 'fail', warn: 'warn', muted: 'muted', accent: 'info' }

/** A state as a small mark and a word: the system's `Badge`, so a state looks
 *  the same here as on every other screen. The word carries the meaning; the
 *  mark is a second, faster channel, never the only one. */
export function StatusPill({
  tone,
  label,
}: {
  tone: StatusTone
  label: string
  /** No longer drawn: nothing loops. The word ("Fetching quotes") already
   *  says the work is still going. Kept so existing callers still compile. */
  pulse?: boolean
}) {
  return <Badge tone={PILL_TONE[tone]}>{label}</Badge>
}

/* ── Signal ─────────────────────────────────────────────────────────────── */

/** The model's signal as one plain word, drawn the same way everywhere:
 *  Buy and Strong Buy in the gain colour, Sell and Strong Sell in the loss
 *  colour, Hold in quiet ink. No box, no bar, no capitals, and a dash when
 *  there is no signal. The word itself is always shown, so the colour is
 *  never the only thing carrying the meaning. */
export function SignalWord({ signal, title }: { signal: string | null | undefined; title?: string }) {
  if (!signal) return <span className="sys-null" title={title}>—</span>
  return <span className="sig-word" data-tone={signalTone(signal)} title={title}>{signal}</span>
}

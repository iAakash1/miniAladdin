/**
 * What each research state means, in one place.
 *
 * Plain TypeScript with no React in it, because three different kinds of
 * consumer need the same words: the `Status` chip (a client component), the
 * hidden description every chip points at (a server component, which cannot
 * read values exported from a 'use client' module), and the key printed in the
 * handbook. One table means the three cannot drift apart - a chip that says
 * "stale" and a key that defines "stale" differently is a trust failure.
 */

export type ResearchState =
  | 'live' | 'recorded' | 'stale' | 'waking' | 'unavailable'
  | 'blocked' | 'experimental' | 'candidate' | 'production' | 'unknown'
  | 'retired' | 'paper' | 'error' | 'warning' | 'info'

export const STATE_TITLE: Record<ResearchState, string> = {
  live:         'Observed now, inside its freshness window',
  recorded:     'A fact read from a stored artifact — it cannot go stale',
  stale:        'Real, but past its freshness window',
  waking:       'Being retrieved; no value yet',
  unavailable:  'Refused or absent. No value is being shown in its place',
  blocked:      'A research constraint prevents this, not an error',
  experimental: 'Exists and is measured, but is not promotable',
  candidate:    'Cleared the development gates; holdout not yet spent',
  production:   'Armed and serving',
  unknown:      'State could not be determined',
  retired:      'Withdrawn from use. Kept in the record, never served',
  paper:        'Simulated. No real order, money or position is involved',
  error:        'The request failed. The cause is shown with it',
  warning:      'Usable, but something about it needs a second look',
  info:         'For the reader’s information; nothing needs doing',
}

export const STATE_LABEL: Record<ResearchState, string> = {
  live: 'Live',
  recorded: 'Recorded',
  stale: 'Stale',
  waking: 'Loading',
  unavailable: 'Unavailable',
  blocked: 'Blocked',
  experimental: 'Experimental',
  candidate: 'Candidate',
  production: 'Production',
  unknown: 'Unknown',
  retired: 'Retired',
  paper: 'Paper',
  error: 'Error',
  warning: 'Warning',
  info: 'Info',
}

/** The order the key lists them in: trust first, then lifecycle, then notices. */
export const STATE_ORDER: readonly ResearchState[] = [
  'live', 'recorded', 'stale', 'waking', 'unavailable', 'unknown',
  'blocked', 'experimental', 'candidate', 'production', 'retired', 'paper',
  'error', 'warning', 'info',
]

/** The id of the shared, hidden description of one state. */
export const stateMeaningId = (state: ResearchState): string => `state-meaning-${state}`

/** Acronyms and names that keep their own spelling inside a re-cased label. */
const KEEP: Record<string, string> = {
  API: 'API', IC: 'IC', PIT: 'PIT', OOS: 'OOS', FRED: 'FRED', SEC: 'SEC', EDGAR: 'EDGAR',
  CPU: 'CPU', GPU: 'GPU', PCA: 'PCA', ETF: 'ETF', CPI: 'CPI', EIA: 'EIA', LLM: 'LLM', OK: 'OK', UTC: 'UTC', FOMC: 'FOMC', ALPACA: 'Alpaca',
}

/**
 * A label as a person writes it: sentence case, with spaces for underscores.
 *
 * State words reach a chip from three places: the table above, the screen that
 * draws the chip, and the backend's own names (SMOKE_COMPLETE, not_ready). A
 * stylesheet used to force every one of them into capitals. Now a label written
 * in capitals or in code form is lower-cased word by word and gets one capital
 * at the front. Acronyms and names in KEEP keep their spelling, and a word with
 * a digit in it (EXP-014, P95) is an id and stays as written. A label already
 * in mixed case is the caller's own wording and is returned unchanged.
 */
export function plainWords(text: string): string {
  const letters = text.replace(/[^A-Za-z]/g, '')
  if (!letters) return text
  if (letters !== letters.toUpperCase() && letters !== letters.toLowerCase()) return text
  const words = text.replace(/_/g, ' ').split(/(\s+)/).map((word) => {
    const bare = word.replace(/[^A-Za-z]/g, '')
    if (!bare || /\d/.test(word)) return word
    const kept = KEEP[bare.toUpperCase()]
    return kept ? word.replace(bare, kept) : word.toLowerCase()
  })
  // One capital at the front, and only on a plain word: "3 flagged" and
  // "v2 momentum" start with a figure or an id, which have no case to change.
  const first = words.findIndex((w) => w.trim() !== '')
  if (first >= 0 && /^[a-z][a-z'’-]*[.,:;]?$/i.test(words[first])) {
    words[first] = words[first].charAt(0).toUpperCase() + words[first].slice(1)
  }
  return words.join('')
}

/**
 * An evidence value as the ledger, the report and the citation titles all
 * print it: Yes or No for a flag, a code such as STRONG_BUY in words, a dash
 * for nothing recorded, and any other value as recorded.
 */
export function evidenceValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'string' && /^[A-Z][A-Z_]*$/.test(value)) return plainWords(value)
  return String(value)
}

/** An evidence unit that agrees with its figure: "1 point", "-13 points". */
export function evidenceUnit(value: unknown, unit: string | null | undefined): string {
  if (!unit) return ''
  return Math.abs(Number(value)) === 1 && /^points$/i.test(unit) ? unit.slice(0, -1) : unit
}

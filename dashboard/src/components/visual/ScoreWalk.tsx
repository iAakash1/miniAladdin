/**
 * How a score adds up, drawn as the walk it is.
 *
 * Every row starts where the one above it stopped. A push to the right is
 * green, a push to the left is red, and the thin drops between rows are the
 * running total. The bands behind it are the engine's own cut points, so where
 * the walk stops and what that is called are the same fact, seen once.
 *
 * The total is ruled off the way a ledger rules off a total: a single line
 * above, a double line below. The small caret beside it is an auditor's mark
 * for a column that was added up again and came to the same figure; it is drawn
 * only when it did, to the precision the parts were recorded at.
 */

import type { CSSProperties } from 'react'

import Tick from '@/components/ui/Tick'
import { fmtSigned } from '@/lib/format'
import { layWalk, zoneOf, type WalkStep } from '@/lib/scoreWalk'

const TONE: Record<string, 'pos' | 'neg' | undefined> = {
  'strong-buy': 'pos', buy: 'pos', sell: 'neg', 'strong-sell': 'neg',
}

export default function ScoreWalk({
  steps, total, verdict, digits = 3, numbered = false, compact = false, label,
}: {
  steps: WalkStep[]
  /** The engine's own total. The steps are added up again and compared with it. */
  total: number
  verdict: string
  digits?: number
  /** Number the rows, where the page around it is numbered. */
  numbered?: boolean
  compact?: boolean
  label: string
}) {
  const w = layWalk(steps, total)
  const zone = zoneOf(total)
  // Each part is recorded to four decimals, so the sum can differ by half of
  // the last digit for every part added.
  const slack = steps.length * 0.00005 + 1e-9
  const addsUp = Math.abs(w.added - total) <= slack
  const pos = (v: number) => `${w.at(v).toFixed(3)}%`

  return (
    <div className={`walk${compact ? ' walk--compact' : ''}`} role="group" aria-label={label}>
      <div className="walk__scale" aria-hidden>
        <span className="walk__axis">
          {w.zones.map((z) => (
            <span
              key={z.key}
              className="walk__zone"
              data-on={z.key === zone ? '' : undefined}
              data-tone={TONE[z.key]}
              style={{ left: pos(z.from), width: `${(w.at(z.to) - w.at(z.from)).toFixed(3)}%` }}
            >
              <span>{z.label}</span>
            </span>
          ))}
          {w.cuts.map((c) => (
            <span key={c} className="walk__at" style={{ left: pos(c) }}>{fmtSigned(c, 2)}</span>
          ))}
        </span>
      </div>

      <div className="walk__field">
        <div className="walk__back" aria-hidden>
          <span className="walk__axis">
            {w.zones.filter((z) => z.key === zone).map((z) => (
              <span
                key={z.key}
                className="walk__band"
                data-tone={TONE[z.key]}
                style={{ left: pos(z.from), width: `${(w.at(z.to) - w.at(z.from)).toFixed(3)}%` }}
              />
            ))}
            {w.cuts.map((c) => <span key={c} className="walk__cut" style={{ left: pos(c) }} />)}
            <span className="walk__cut walk__cut--zero" style={{ left: pos(0) }} />
          </span>
        </div>

        <ol className="walk__rows">
          {w.steps.map((s, i) => (
            <li
              key={s.key}
              className={`walk__row${numbered ? ' ln' : ''}`}
              style={{ '--i': i } as CSSProperties}
            >
              <span className="walk__label">
                <span>{s.label}</span>
                {s.note ? <small>{s.note}</small> : null}
              </span>
              <span className="walk__axis" aria-hidden>
                <span
                  className="walk__bar"
                  data-tone={s.value >= 0 ? 'pos' : 'neg'}
                  style={{ left: pos(Math.min(s.from, s.to)), width: `${Math.abs(w.at(s.to) - w.at(s.from)).toFixed(3)}%` }}
                />
                <span className="walk__drop" style={{ left: pos(s.to) }} />
              </span>
              <span className={`walk__v ${s.value >= 0 ? 'sys-pos' : 'sys-neg'}`}>{fmtSigned(s.value, digits)}</span>
            </li>
          ))}
        </ol>

        <div className={`walk__total${numbered ? ' ln' : ''}`}>
          <span className="walk__label"><span>Total</span>{addsUp ? <small>added up again <Tick kind="added" /></small> : null}</span>
          <span className="walk__axis" aria-hidden>
            <span className="walk__stop" data-tone={TONE[zone]} style={{ left: pos(total) }}>
              <span>{verdict}</span>
            </span>
          </span>
          <span className="walk__v walk__v--total">{fmtSigned(total, digits)}</span>
        </div>
      </div>
    </div>
  )
}

'use client'

import { useEffect, useState } from 'react'

import { fetchMacroClient } from '@/lib/api'
import { formatDay } from '@/lib/quantity'
import type { Macro } from '@/lib/types'

function pct(v: number | null, digits = 2): string {
  return v === null || !Number.isFinite(v) ? '—' : `${v.toFixed(digits)}%`
}

/**
 * The economic readings the engine is using now, from FRED. Fetched when the
 * page loads, unlike the recorded run above it. FRED publishes daily and
 * monthly figures, so these are the latest published ones and not a live feed:
 * each carries its own date, and the strip goes away when nothing answers.
 */
export default function LiveMacro() {
  const [state, setState] = useState<{ m?: Macro; failed?: boolean } | null>(null)

  useEffect(() => {
    let alive = true
    fetchMacroClient()
      .then((m) => { if (alive) setState(m ? { m } : { failed: true }) })
      .catch(() => { if (alive) setState({ failed: true }) })
    return () => { alive = false }
  }, [])

  if (state?.failed || state?.m?.status === 'UNAVAILABLE') return null
  const m = state?.m
  const dates = m?.observationDates ?? {}
  const cells: Array<[label: string, value: string, date: string | undefined]> = m ? [
    ['State', m.status.toLowerCase(), undefined],
    ['10-year minus 2-year yield', pct(m.yieldSpread), dates.yield_spread],
    ['Inflation, past year', pct(m.cpi), dates.inflation_rate],
    ['Fed funds rate', pct(m.fedRate), dates.fed_funds_rate],
  ] : []

  return (
    <section className="lp-live" aria-label="The economy, as the engine reads it now">
      <div className="lp-sheet">
        <div className="lp-live__row ln">
          <span className="lp-live__k">
            <span className="dot" data-tone={m ? (m.stale ? 'warn' : 'pos') : 'muted'} aria-hidden />
            The economy now, from FRED{m?.stale ? ' (out of date)' : ''}
          </span>
          {m ? (
            <dl className="lp-live__cells">
              {cells.map(([label, value, date]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}{date ? <small>{formatDay(date)}</small> : null}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <div className="lp-live__cells" aria-hidden>
              {[0, 1, 2, 3].map((i) => <span key={i} className="sys-skeleton" style={{ width: 120, height: 18 }} />)}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

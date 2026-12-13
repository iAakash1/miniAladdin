'use client'

/**
 * Performance Leaders — a different question from Top Ranked Ideas.
 *
 * Top Ranked asks what the model thinks now. This asks how a security has
 * actually done, adjusted for what it put a holder through. They disagree
 * often, and the disagreement is the useful part: a name can have compounded
 * beautifully and still carry a HOLD because it is expensive today.
 *
 * So the model signal sits on every row here, exactly as it does on the
 * trending list. A leaderboard of past performance shown without the current
 * verdict beside it is the shape that reads as a recommendation, and it is not
 * one.
 */

import { useEffect, useState } from 'react'

import { Panel, Prose, StateBlock } from '@/components/system'
import { SignalWord } from '@/components/ui/DataMarks'
import CompanyIdentity from '@/components/visual/CompanyIdentity'
import { readerError } from '@/lib/failure'
import { type ExploreRow, fetchRecommendations } from '@/lib/explore'

const dash = '—'

function pct(value: number | null): string {
  return value === null || !Number.isFinite(value) ? dash : `${(value * 100).toFixed(1)}%`
}

export default function PerformanceLeaders({
  limit = 5,
  mode = 'beginner',
}: {
  limit?: number
  mode?: 'beginner' | 'intermediate' | 'advanced'
}) {
  const [rows, setRows] = useState<ExploreRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const body = await fetchRecommendations(limit)
        if (live) setRows(body.performance_leaders ?? [])
      } catch (e) {
        if (live) setError((e as Error).message)
      } finally {
        if (live) setLoading(false)
      }
    })()
    return () => { live = false }
  }, [limit])

  return (
    <Panel title="Performance leaders" subtitle="Strongest risk-adjusted history">
      <Prose>
        Measured against the benchmark and adjusted for volatility, downside and
        drawdown — not ranked by raw gain. Past performance is not a forecast,
        and it is not the model&apos;s current view: the signal beside each name is.
      </Prose>

      {loading ? (
        <StateBlock state="waking" title="Reading performance history" detail="From the latest saved ranking" />
      ) : error ? (
        <StateBlock state="unavailable" title="Performance unavailable" detail={`${readerError(error)}.`} />
      ) : !rows || rows.length === 0 ? (
        <p className="sys-empty">No security had enough history to be scored on performance.</p>
      ) : (
        <ol className="bg__rows">
          {rows.map((row) => (
            <li key={row.symbol} className="bg__row">
              <CompanyIdentity
                symbol={row.symbol}
                name={row.company_name}
                size="sm"
                href={mode === 'advanced'
                  ? `/company/${encodeURIComponent(row.symbol)}`
                  : `/${mode}/company/${encodeURIComponent(row.symbol)}`}
              />
              <span className="bg__figs">
                Grade {row.performance_grade ?? dash} · 6 months against the market {pct(row.excess_return_6m)}
              </span>
              {/* Adjacent, never substituted for the above. */}
              <span className="bg__sig">Signal <SignalWord signal={row.model_signal} /></span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  )
}

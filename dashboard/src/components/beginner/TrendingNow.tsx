'use client'

/**
 * Trending Now.
 *
 * The one component most likely to be misread, so the distinction is drawn
 * explicitly on every row: trending measures movement and attention, and the
 * model signal is a separate fact printed beside it. A security collapsing on
 * heavy coverage belongs at the top of this list *and* may carry a Sell
 * signal, and a reader who sees only the first half has been misled by the
 * layout rather than by the data.
 */

import { useEffect, useState } from 'react'

import { Panel, Prose, StateBlock } from '@/components/system'
import { SignalWord } from '@/components/ui/DataMarks'
import CompanyIdentity from '@/components/visual/CompanyIdentity'
import { readerError } from '@/lib/failure'
import { type ExploreRow, fetchExplore } from '@/lib/explore'

const dash = '—'

const DIRECTION: Record<string, string> = {
  trending_up: 'Trending up',
  trending_down: 'Trending down',
  high_attention: 'High attention',
}

export default function TrendingNow({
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
        const body = await fetchExplore({ category: 'trending', limit })
        if (live) setRows(body.results)
      } catch (e) {
        if (live) setError((e as Error).message)
      } finally {
        if (live) setLoading(false)
      }
    })()
    return () => { live = false }
  }, [limit])

  return (
    <Panel title="Trending now" subtitle="Movement and attention">
      <Prose>
        Trending is not a recommendation. A security falling sharply on heavy
        news coverage belongs here, and its model signal is shown beside it.
      </Prose>

      {loading ? (
        <StateBlock state="waking" title="Reading recent activity" detail="From the latest saved ranking" />
      ) : error ? (
        <StateBlock state="unavailable" title="Trending unavailable" detail={`${readerError(error)}.`} />
      ) : !rows || rows.length === 0 ? (
        <p className="sys-empty">No security cleared the eligibility policy for a trend reading.</p>
      ) : (
        <ul className="bg__rows">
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
                {row.trend_direction ? DIRECTION[row.trend_direction] ?? row.trend_direction : dash}
              </span>
              {/* Deliberately adjacent, never substituted for the above. */}
              <span className="bg__sig">Signal <SignalWord signal={row.model_signal} /></span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

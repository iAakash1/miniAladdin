'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

import { Panel, StateBlock, Value } from '@/components/system'
import { SignalWord } from '@/components/ui/DataMarks'
import CompanyIdentity from '@/components/visual/CompanyIdentity'
import { readerError } from '@/lib/failure'
import { type ExploreRow, type RecommendationsResponse, freshness } from '@/lib/explore'
import { fmtSigned } from '@/lib/format'
import { readResource } from '@/lib/resource'

type View = 'ranked' | 'sectors' | 'conviction' | 'performance'

const VIEWS: Array<{ key: View; label: string; note: string }> = [
  { key: 'ranked', label: 'Top ranked', note: 'Ordered by the strength of the signal, adjusted for confidence, risk and how complete the evidence is.' },
  { key: 'sectors', label: 'Best in each sector', note: 'The highest-ranked company in each sector, so one busy sector cannot fill the list.' },
  { key: 'conviction', label: 'High conviction', note: 'Only companies that meet every conviction condition at once. Often empty, on purpose.' },
  { key: 'performance', label: 'Performance leaders', note: 'Best returns against the market over six months, adjusted for risk. This looks back; it is not today’s signal.' },
]

function rowsOf(d: RecommendationsResponse, view: View): ExploreRow[] {
  return view === 'ranked' ? d.top_ranked
    : view === 'sectors' ? d.across_sectors ?? []
      : view === 'conviction' ? d.high_conviction : d.performance_leaders
}

function num(v: number | null | undefined, digits = 0): string {
  return v === null || v === undefined || !Number.isFinite(v) ? '—' : v.toFixed(digits)
}

/** What the panel's subtitle says: a shortfall only when there is one, and how fresh the list is. */
function summary(d: RecommendationsResponse | undefined): string | undefined {
  if (!d) return undefined
  const fresh = d.generated_at ? freshness(d.generated_at) : null
  const short = d.eligible_count < d.evaluated_count
    ? `${d.eligible_count} of ${d.evaluated_count} companies had enough fresh data to rank`
    : null
  const updated = fresh ? `Updated ${fresh}` : null
  return [short, updated].filter(Boolean).join('. ') || undefined
}

/** The engine's ranked lists, one at a time. */
export default function Ideas() {
  const [view, setView] = useState<View>('ranked')
  const [answer, setAnswer] = useState<{ d?: RecommendationsResponse; error?: string } | null>(null)
  const tabs = useRef<Array<HTMLButtonElement | null>>([])

  useEffect(() => {
    let alive = true
    readResource<RecommendationsResponse>('/api/recommendations?limit=8', 'snapshot')
      .then((d) => { if (alive) setAnswer({ d }) })
      .catch((e: Error) => { if (alive) setAnswer({ error: e.message }) })
    return () => { alive = false }
  }, [])

  const d = answer?.d
  const rows = d ? rowsOf(d, view) : []
  const note = VIEWS.find((v) => v.key === view)?.note
  const bySector = view === 'sectors'

  // Arrow keys move between the tabs, as they do in every tab list.
  const move = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? VIEWS.length - 1 : null
    if (to === null) return
    e.preventDefault()
    const j = (to + VIEWS.length) % VIEWS.length
    setView(VIEWS[j].key)
    tabs.current[j]?.focus()
  }

  return (
    <Panel
      title="Ranked companies"
      subtitle={summary(d)}
      actions={<Link className="sys-meta sys-meta--strong" href="/explore">Open screener →</Link>}
      flush
    >
      <div className="sys-tabs" role="tablist" aria-label="Lists">
        {VIEWS.map((v, i) => (
          <button
            key={v.key}
            ref={(el) => { tabs.current[i] = el }}
            type="button"
            role="tab"
            id={`ideas-tab-${v.key}`}
            aria-controls="ideas-panel"
            className="sys-tab"
            aria-selected={view === v.key}
            tabIndex={view === v.key ? 0 : -1}
            onClick={() => setView(v.key)}
            onKeyDown={(e) => move(e, i)}
          >
            {v.label}
            {d ? <span className="sys-tab__count">{rowsOf(d, v.key).length}</span> : null}
          </button>
        ))}
      </div>
      <div id="ideas-panel" role="tabpanel" aria-labelledby={`ideas-tab-${view}`}>
        {answer === null ? (
          <StateBlock state="waking" title="Loading ranked companies" />
        ) : answer.error ? (
          <StateBlock state="unavailable" title="Rankings could not be loaded" detail={`${readerError(answer.error)}.`} />
        ) : rows.length ? (
          <>
          {d?.stale ? (
            <StateBlock
              state="stale"
              title="This ranking is not current"
              detail={d.stale_reason?.includes('in progress')
                ? 'A newer ranking is being worked out. This is the previous one.'
                : 'The last refresh did not finish, so this is the previous ranking.'}
            />
          ) : null}
          <div className="sys-scroll-x">
            <table className="sys-table home-ideas__t">
              <thead>
                <tr>
                  <th scope="col">Company</th>
                  {bySector ? <th scope="col">Sector</th> : null}
                  <th scope="col">Signal</th>
                  <th scope="col" className="num">{view === 'performance' ? 'vs market, 6 months' : 'Rank score'}</th>
                  <th scope="col" className="num">Confidence</th>
                  <th scope="col">Risk</th>
                  <th scope="col" className="num">Price</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, bySector ? 11 : 8).map((r) => (
                  <tr key={r.symbol}>
                    <td>
                      <CompanyIdentity symbol={r.symbol} name={r.company_name} size="sm" href={`/company/${encodeURIComponent(r.symbol)}`} />
                    </td>
                    {bySector ? <td className="home-dim">{r.sector ?? '—'}</td> : null}
                    <td><SignalWord signal={r.model_signal} /></td>
                    <td className="num">
                      {view === 'performance'
                        ? (r.excess_return_6m === null ? '—' : `${fmtSigned(r.excess_return_6m * 100, 1)}%`)
                        : num(r.overall_rank, 1)}
                    </td>
                    <td className="num">{num(r.confidence)}</td>
                    <td className="home-dim">{r.risk_level ? r.risk_level.charAt(0).toUpperCase() + r.risk_level.slice(1).toLowerCase() : '—'}</td>
                    <td className="num"><Value value={r.price ?? null} kind="currency" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        ) : (
          <p className="sys-empty home-ideas__empty">
            {view === 'conviction'
              ? `No company meets every conviction condition right now.${d?.near_conviction.length ? ` The closest is ${d.near_conviction[0].symbol}, which misses ${d.near_conviction[0].conviction_blocked_by.length}.` : ''}`
              : 'Nothing to list here right now.'}
          </p>
        )}
        <p className="home-ideas__note">{note} Not personalised advice.</p>
      </div>
    </Panel>
  )
}

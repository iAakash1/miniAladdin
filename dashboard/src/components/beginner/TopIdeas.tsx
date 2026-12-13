'use client'

/**
 * Top ranked ideas.
 *
 * Nothing here is a list of favourites. The component asks the backend for the
 * current overall ranking and renders whatever comes back; if the ranking
 * changes, these rows change, and if nothing clears the eligibility policy
 * this renders an empty state rather than relaxing anything to fill the slots.
 *
 * Every row carries the qualifiers beside the signal — risk, confidence, data
 * coverage — because a signal shown on its own is the one presentation of this
 * data that reads as a recommendation.
 */

import Link from 'next/link'
import { useEffect, useState, useSyncExternalStore } from 'react'

import { readerError } from '@/lib/failure'
import { factorReason } from '@/lib/history'
import { emptySnapshot, subscribeSymbols, toggleWatch, watchSnapshot } from '@/lib/symbols'

import { Panel, Prose, StateBlock } from '@/components/system'
import { SignalWord } from '@/components/ui/DataMarks'
import CompanyIdentity from '@/components/visual/CompanyIdentity'
import { DISCLAIMER } from '@/lib/beginner'
import {
  type ExploreRow, type RecommendationsResponse, fetchRecommendations, freshness,
} from '@/lib/explore'

const dash = '—'

/** The shared local watchlist, so a name added here shows up in the terminal. */
function WatchToggle({ symbol }: { symbol: string }) {
  // Read as an external store. The server snapshot is empty because
  // localStorage does not exist during the server render, which is what keeps
  // hydration consistent.
  const watching = useSyncExternalStore(subscribeSymbols, watchSnapshot, emptySnapshot)
  const watched = watching.includes(symbol.trim().toUpperCase())

  return (
    <button
      type="button"
      className="sys-btn sys-btn--xs"
      aria-pressed={watched}
      aria-label={watched ? `Remove ${symbol} from watchlist` : `Add ${symbol} to watchlist`}
      onClick={() => toggleWatch(symbol)}
    >
      {watched ? 'Watching' : 'Watch'}
    </button>
  )
}


type Experience = 'beginner' | 'intermediate' | 'advanced'

function companyHref(mode: Experience, symbol: string, paper = false): string {
  if (mode === 'advanced') {
    return `/company/${encodeURIComponent(symbol)}${paper ? '?paper=1' : ''}`
  }
  return `/${mode}/company/${encodeURIComponent(symbol)}${paper ? '?paper=1' : ''}`
}

function compareHref(mode: Experience, symbol: string): string {
  return mode === 'advanced'
    ? `/terminal/compare?a=${encodeURIComponent(symbol)}`
    : `/${mode}/compare?a=${encodeURIComponent(symbol)}`
}

/** One idea: who, the figures that qualify the signal, the signal, then why and what to do. */
function IdeaRow({ row, mode }: { row: ExploreRow; mode: Experience }) {
  const figures = [
    `Rank score ${row.overall_rank?.toFixed(1) ?? dash}`,
    `Confidence ${row.confidence ?? dash}/100`,
    `Risk ${row.risk_level ? row.risk_level.toLowerCase() : dash}`,
    `Data ${row.data_completeness === null ? dash : `${Math.round(row.data_completeness * 100)}%`}`,
    `Performance ${row.performance_grade ?? dash}`,
    `Price ${row.price === null ? dash : `$${row.price.toFixed(2)}`}`,
  ]
  return (
    <li className="bg__row">
      <CompanyIdentity symbol={row.symbol} name={row.company_name} size="sm" href={companyHref(mode, row.symbol)} />
      <span className="bg__figs">{figures.join(' · ')}</span>
      {/* Label plus tone, never tone alone — the verdict has to survive for
          a reader who cannot distinguish the colours. */}
      <span className="bg__sig">Signal <SignalWord signal={row.model_signal} /></span>
      <span className="bg__sub">
        <span>Strongest support: {factorReason(row.top_positive) ?? dash}</span>
        <span>Main caution: {factorReason(row.top_caution) ?? dash}</span>
        <span className="bg__acts">
          <Link href={compareHref(mode, row.symbol)} className="sys-btn sys-btn--ghost sys-btn--xs">Compare</Link>
          <WatchToggle symbol={row.symbol} />
          <Link href={companyHref(mode, row.symbol, true)} className="sys-btn sys-btn--ghost sys-btn--xs">Paper trade</Link>
          {row.price_as_of ? <span className="sys-meta">Priced {row.price_as_of}</span> : null}
        </span>
      </span>
    </li>
  )
}

export default function TopIdeas({
  limit = 4,
  mode = 'beginner',
}: {
  limit?: number
  mode?: Experience
}) {
  const [data, setData] = useState<RecommendationsResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const body = await fetchRecommendations(limit)
        if (live) setData(body)
      } catch (e) {
        if (live) setError((e as Error).message)
      } finally {
        if (live) setLoading(false)
      }
    })()
    return () => { live = false }
  }, [limit])

  return (
    <Panel
      title="Top ranked ideas"
      subtitle="Highest scoring under the quantitative model"
    >
      <Prose>{DISCLAIMER}</Prose>

      {loading ? (
        <StateBlock state="waking" title="Ranking the universe" detail="From the latest saved ranking" />
      ) : error ? (
        <StateBlock state="unavailable" title="Rankings unavailable" detail={`${readerError(error)}.`} />
      ) : !data || data.results.length === 0 ? (
        <p className="sys-empty">
          No security in the universe met the eligibility policy today. The list
          is not padded out when nothing qualifies.
        </p>
      ) : (
        <>
          {data.stale ? (
            <StateBlock
              state="stale"
              title="These rankings are not current"
              detail={data.stale_reason ?? 'The last refresh did not complete'}
            />
          ) : null}
          <ol className="bg__rows">
            {data.results.map((row) => (
              <IdeaRow key={row.symbol} row={row} mode={mode} />
            ))}
          </ol>
          <Prose>
            Ranked {data.eligible_count} of {data.evaluated_count} securities
            {freshness(data.generated_at) ? ` · updated ${freshness(data.generated_at)}` : ''}
            {` · universe ${data.universe_version}`}
          </Prose>
        </>
      )}
    </Panel>
  )
}

'use client'

/**
 * Sector leaders: the engine's best-ranked eligible name in each sector.
 *
 * A reading of the same deterministic ordering as the ranked universe, one
 * sector at a time — so a reader sees ideas across the market rather than
 * eight names from whichever sector is leading this month. Nothing here is
 * chosen by a model's prose: the rank, signal, confidence and risk are the
 * engine's, and the two reasons are the factors that contributed most for and
 * against. A sector's best name keeps its own signal, Hold included.
 *
 * Drawn as the same company rows as the other ranked lists in the experience
 * modes: who, the figures, the signal, and the reasons under them.
 */

import Link from 'next/link'
import { useEffect, useState } from 'react'

import { Panel, Prose, StateBlock } from '@/components/system'
import { SignalWord } from '@/components/ui/DataMarks'
import CompanyIdentity from '@/components/visual/CompanyIdentity'
import { readerError } from '@/lib/failure'
import { type ExploreRow, type RecommendationsResponse, freshness } from '@/lib/explore'
import { fmtPrice } from '@/lib/format'
import { factorReason } from '@/lib/history'
import { readResource } from '@/lib/resource'

const dash = '—'

const isBuy = (signal: string | null): boolean => Boolean(signal && /buy/i.test(signal))

function LeaderRow({ r, href }: { r: ExploreRow; href: string }) {
  const plus = factorReason(r.top_positive)
  const minus = factorReason(r.top_caution)
  const figures = [
    r.sector ?? dash,
    `Rank score ${r.overall_rank === null ? dash : r.overall_rank.toFixed(1)}`,
    `Confidence ${r.confidence ?? dash}/100`,
    `Risk ${r.risk_level ? r.risk_level.toLowerCase() : dash}`,
  ]
  return (
    <li className="bg__row">
      <CompanyIdentity symbol={r.symbol} name={r.company_name} size="sm" href={href} />
      <span className="bg__figs">
        {figures.join(' · ')} · Price{' '}
        <span title={r.price_as_of ? `close ${r.price_as_of}${r.stale ? ' · stale' : ''}` : undefined}>{fmtPrice(r.price)}</span>
      </span>
      <span className="bg__sig">Signal <SignalWord signal={r.model_signal} /></span>
      {plus || minus ? (
        <span className="bg__sub">
          {plus ? <span>Strongest support: {plus}</span> : null}
          {minus ? <span>Main caution: {minus}</span> : null}
        </span>
      ) : null}
    </li>
  )
}

export default function SectorLeaders({
  companyHref = (symbol: string) => `/company/${encodeURIComponent(symbol)}`,
  screenerHref = '/explore',
}: {
  /** Where a row opens. Experience modes keep the reader in their own workspace. */
  companyHref?: (symbol: string) => string
  screenerHref?: string
} = {}) {
  const [answer, setAnswer] = useState<{ d?: RecommendationsResponse; error?: string } | null>(null)

  useEffect(() => {
    let alive = true
    // The same resource the ranked-universe panel reads, so Home asks once.
    readResource<RecommendationsResponse>('/api/recommendations?limit=8', 'snapshot')
      .then((d) => { if (alive) setAnswer({ d }) })
      .catch((e: Error) => { if (alive) setAnswer({ error: e.message }) })
    return () => { alive = false }
  }, [])

  const d = answer?.d
  const rows = d?.across_sectors ?? []
  const buys = rows.filter((r) => isBuy(r.model_signal)).length
  const fresh = d?.generated_at ? freshness(d.generated_at) : null

  return (
    <Panel
      title="Sector leaders"
      subtitle={d && rows.length
        ? `Best-ranked company in ${rows.length} sectors · ${buys} rated buy${fresh ? ` · updated ${fresh}` : ''}`
        : 'Best-ranked company in each sector'}
      actions={<Link className="sys-meta sys-meta--strong" href={screenerHref}>Open screener →</Link>}
    >
      <Prose>
        One company per sector, ordered by the screener&apos;s deterministic
        ranking, so one busy sector cannot fill the list. Not personalised advice.
      </Prose>
      {answer === null ? (
        <StateBlock state="waking" title="Loading sector leaders" />
      ) : answer.error ? (
        <StateBlock state="unavailable" title="Sector leaders are unavailable" detail={`${readerError(answer.error)}. The ranking is rebuilt from the screener universe; nothing is listed in its place.`} />
      ) : rows.length ? (
        <>
          {d?.stale ? (
            <StateBlock state="stale" title="This ranking is not current" detail={d.stale_reason ?? 'The last refresh did not complete'} />
          ) : null}
          <ol className="bg__rows">
            {rows.map((r) => <LeaderRow key={r.symbol} r={r} href={companyHref(r.symbol)} />)}
          </ol>
        </>
      ) : (
        <StateBlock
          state="unknown"
          title="No sector has an eligible name right now"
          detail="Eligibility is a gate, not a ranking: a security without fresh prices or enough evidence is left out rather than filled in."
        />
      )}
    </Panel>
  )
}

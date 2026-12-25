'use client'

/**
 * Cross-sectional rankings, one dimension at a time.
 *
 * Two things this component is careful about.
 *
 * **Trending is not a recommendation.** A security can lead the trending tab
 * while carrying a SELL verdict, so the model signal is rendered on every row
 * of every tab — including that one. A reader who sees "trending" without the
 * verdict beside it has been told half a fact.
 *
 * **A missing number is drawn as missing.** Every financial field arrives
 * nullable and renders as an em dash. Nothing is coerced to zero, because a
 * price of "$0.00" and a price we could not obtain are different claims and
 * only one of them is ours to make.
 */

import { useEffect, useId, useState } from 'react'
import { useSearchParams } from 'next/navigation'

import ThemeSearch from './ThemeSearch'
import { readerError } from '@/lib/failure'
import { DataTable } from '@/components/system/DataTable'
import CompanyIdentity from '@/components/visual/CompanyIdentity'
import SectorMark from '@/components/visual/SectorMark'
import { Panel, Prose, StateBlock, Strip } from '@/components/system'
import { StripSkeleton } from '@/components/system/composition'
import { SignalWord } from '@/components/ui/DataMarks'
import {
  type CategoryKey, type ExploreCategory, type ExploreResponse, type ExploreRow,
  fetchCategories, fetchExplore, freshness,
} from '@/lib/explore'
import { factorReason } from '@/lib/history'

const dash = '—'

function num(value: number | null | undefined, digits = 2, suffix = ''): string {
  return value === null || value === undefined || !Number.isFinite(value)
    ? dash
    // Grouped like every other figure here: 1,081.25, not 1081.25.
    : `${value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}${suffix}`
}

function pct(value: number | null | undefined, digits = 0): string {
  return value === null || value === undefined || !Number.isFinite(value)
    ? dash
    : `${(value * 100).toFixed(digits)}%`
}

/** A band as a word in sentence case: "MEDIUM" reads "Medium". */
function sentenceCase(word: string | null | undefined): string {
  if (!word) return dash
  const w = word.replace(/_/g, ' ').toLowerCase()
  return w.charAt(0).toUpperCase() + w.slice(1)
}

const TREND_LABEL: Record<string, string> = {
  trending_up: 'Trending up',
  trending_down: 'Trending down',
  high_attention: 'High attention',
}

/** The column that explains the tab you are on. */
function categoryValue(row: ExploreRow, key: CategoryKey): string {
  switch (key) {
    case 'overall': return num(row.overall_rank, 1)
    case 'trending': return num(row.trend_score, 1)
    case 'momentum': return num(row.momentum_percentile, 0)
    case 'quality': return num(row.quality_percentile, 0)
    case 'value': return num(row.value_percentile, 0)
    case 'profitability': return num(row.profitability_sector_percentile, 0)
    case 'performance': return row.performance_grade
      ? `${num(row.performance_score, 0)} · ${row.performance_grade}`
      : num(row.performance_score, 0)
    case 'low_risk': return num(row.risk_score, 0)
    case 'news_buzz': return num(row.news_buzz, 0)
    case 'analyst_upside': return pct(row.analyst_upside, 1)
    default: return dash
  }
}

function categorySort(row: ExploreRow, key: CategoryKey): number | null {
  switch (key) {
    case 'overall': return row.overall_rank
    case 'trending': return row.trend_score
    case 'momentum': return row.momentum_percentile
    case 'quality': return row.quality_percentile
    case 'value': return row.value_percentile
    case 'profitability': return row.profitability_sector_percentile
    case 'performance': return row.performance_score
    case 'low_risk': return row.risk_score
    case 'news_buzz': return row.news_buzz
    case 'analyst_upside': return row.analyst_upside
    default: return null
  }
}

interface Filters {
  sector: string
  signal: string
  maxRisk: string
  minConfidence: string
}

const EMPTY: Filters = { sector: '', signal: '', maxRisk: '', minConfidence: '' }

export default function ExploreBoard({
  mode = 'advanced',
}: {
  mode?: 'beginner' | 'intermediate' | 'advanced'
}) {
  // Beginner and advanced open different depths of the *same* analysis. The
  // link differs; the security behind it, and its verdict, do not.
  const securityHref = (symbol: string) => mode === 'advanced'
    ? `/company/${encodeURIComponent(symbol)}`
    : `/${mode}/company/${encodeURIComponent(symbol)}`

  const searchParams = useSearchParams()
  const requestedCategory = searchParams.get('category')
  const [categories, setCategories] = useState<ExploreCategory[]>([])
  const [active, setActive] = useState<CategoryKey>(() => (
    requestedCategory === 'trending'
      || requestedCategory === 'momentum'
      || requestedCategory === 'quality'
      || requestedCategory === 'value'
      || requestedCategory === 'profitability'
      || requestedCategory === 'performance'
      || requestedCategory === 'low_risk'
      || requestedCategory === 'news_buzz'
      || requestedCategory === 'analyst_upside'
      ? requestedCategory
      : 'overall'
  ))
  const [filters, setFilters] = useState<Filters>(EMPTY)
  const [data, setData] = useState<ExploreResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  // Every sector seen in an answer that was not already narrowed to one. The
  // menu is built from these, so choosing a sector does not shrink the menu
  // to that one sector.
  const [sectors, setSectors] = useState<string[]>([])
  const ids = useId()

  useEffect(() => {
    let live = true
    void fetchCategories()
      .then((list) => live && setCategories(list))
      .catch(() => live && setCategories([]))
    return () => { live = false }
  }, [])

  // The request is issued asynchronously so no state is set synchronously in
  // the effect body — a synchronous setState there re-renders before the
  // browser paints and cascades through the tab and filter state.
  //
  // `live` is the race guard: switching tabs twice quickly leaves two
  // requests outstanding, and without it the slower one lands last and
  // silently overwrites the tab the reader is actually looking at.
  useEffect(() => {
    let live = true
    void (async () => {
      setLoading(true)
      setError(null)
      try {
        const body = await fetchExplore({
          category: active,
          sector: filters.sector || undefined,
          signal: filters.signal || undefined,
          max_risk: filters.maxRisk ? Number(filters.maxRisk) : undefined,
          min_confidence: filters.minConfidence ? Number(filters.minConfidence) : undefined,
          limit: mode === 'advanced' ? 40 : mode === 'intermediate' ? 24 : 12,
        })
        if (live) {
          setData(body)
          if (!filters.sector) {
            setSectors((prev) => {
              const all = new Set(prev)
              for (const r of body.results) if (r.sector) all.add(r.sector)
              return all.size === prev.length ? prev : [...all].sort()
            })
          }
        }
      } catch (e) {
        if (live) setError((e as Error).message)
      } finally {
        if (live) setLoading(false)
      }
    })()
    return () => { live = false }
  }, [active, filters, mode])

  const activeCategory = categories.find((c) => c.key === active)
  const tabs = categories.length ? categories : [{ key: 'overall', label: 'Overall' } as ExploreCategory]
  const at = tabs.findIndex((c) => c.key === active)
  const filtered = Object.values(filters).some(Boolean)

  const onTabKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const next =
      e.key === 'ArrowRight' ? (at + 1) % tabs.length
        : e.key === 'ArrowLeft' ? (at - 1 + tabs.length) % tabs.length
          : e.key === 'Home' ? 0
            : e.key === 'End' ? tabs.length - 1
              : -1
    if (next < 0) return
    e.preventDefault()
    setActive(tabs[next].key)
    document.getElementById(`${ids}-${tabs[next].key}`)?.focus()
  }

  return (
    <>
      {/* The ranking's figures, as the page's one strip. While a new tab is
          read, the last answer's figures stay rather than blinking out; when it
          could not be read they go, because they describe another ranking. */}
      {data && !error ? (
        <Strip metrics={[
          { label: 'Shown', value: data.count, kind: 'count' },
          { label: 'Eligible to rank', value: `${data.eligible_count} of ${data.evaluated_count}` },
          { label: 'Updated', value: freshness(data.generated_at) ?? null },
        ]} />
      ) : loading ? <StripSkeleton items={3} /> : null}

      <ThemeSearch companyHref={securityHref} />

      <Panel
        title="Ranked companies"
        subtitle={activeCategory?.blurb ? <span title={activeCategory.blurb}>{activeCategory.blurb}</span> : undefined}
        flush
      >
        <div className="sys-tabs" role="tablist" aria-label="Rank companies by">
          {tabs.map((c, i) => (
            <button
              key={c.key}
              id={`${ids}-${c.key}`}
              type="button"
              role="tab"
              className="sys-tab"
              aria-selected={active === c.key}
              aria-controls={`${ids}-panel`}
              tabIndex={i === Math.max(0, at) ? 0 : -1}
              onClick={() => setActive(c.key)}
              onKeyDown={onTabKey}
            >
              {sentenceCase(c.label)}
            </button>
          ))}
        </div>

        <div id={`${ids}-panel`} role="tabpanel" aria-labelledby={`${ids}-${active}`}>
          <div className="xp__filters" role="group" aria-label="Filters">
            <label className="xp__field">
              <span className="sys-label">Sector</span>
              <select
                className="sys-input"
                value={filters.sector}
                onChange={(e) => setFilters({ ...filters, sector: e.target.value })}
              >
                <option value="">All sectors</option>
                {sectors.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="xp__field">
              <span className="sys-label">Model signal</span>
              <select
                className="sys-input"
                value={filters.signal}
                onChange={(e) => setFilters({ ...filters, signal: e.target.value })}
              >
                <option value="">Any signal</option>
                <option value="Strong Buy">Strong Buy</option>
                <option value="Buy">Buy</option>
                <option value="Hold">Hold</option>
                <option value="Sell">Sell</option>
                <option value="Strong Sell">Strong Sell</option>
              </select>
            </label>
            <label className="xp__field">
              <span className="sys-label">Risk at most</span>
              <input
                className="sys-input"
                type="number" min={0} max={100} placeholder="Any"
                value={filters.maxRisk}
                onChange={(e) => setFilters({ ...filters, maxRisk: e.target.value })}
              />
            </label>
            <label className="xp__field">
              <span className="sys-label">Confidence at least</span>
              <input
                className="sys-input"
                type="number" min={0} max={100} placeholder="Any"
                value={filters.minConfidence}
                onChange={(e) => setFilters({ ...filters, minConfidence: e.target.value })}
              />
            </label>
            {filtered ? (
              <button type="button" className="sys-btn sys-btn--ghost sys-btn--xs" onClick={() => setFilters(EMPTY)}>
                Clear filters
              </button>
            ) : null}
          </div>

          {data?.stale ? (
            <StateBlock
              state="stale"
              title="These rankings are not current"
              detail={data.stale_reason ?? 'The last refresh did not complete'}
            >
              <Prose>
                Shown because out-of-date rankings a reader knows about are more
                useful than an empty page they cannot interpret.
              </Prose>
            </StateBlock>
          ) : null}

          {loading ? (
            <StateBlock state="waking" title="Ranking the universe" detail="From the latest saved ranking" />
          ) : error ? (
            <StateBlock state="unavailable" title="Rankings unavailable" detail={`${readerError(error)}.`} />
          ) : !data || data.results.length === 0 ? (
            <p className="sys-empty xp__empty">
              Nothing in the universe met both the eligibility policy and these
              filters. Widening the filters is the first thing to try.
            </p>
          ) : (
            <DataTable
              rows={data.results}
              rowKey={(r) => r.symbol}
              density="normal"
              filterPlaceholder="Filter by symbol or company"
              limit={0}
              initialSort={{ key: 'category', direction: activeCategory?.descending === false ? 'asc' : 'desc' }}
              empty="No security matched these filters."
              onSelect={(r) => { window.location.href = securityHref(r.symbol) }}
              columns={[
                {
                  key: 'security', header: 'Security',
                  text: (r) => `${r.symbol} ${r.company_name}`,
                  sort: (r) => r.symbol,
                  render: (r) => (
                    <span className="xp__id">
                      <CompanyIdentity symbol={r.symbol} name={r.company_name} size="sm" href={securityHref(r.symbol)} />
                      {active === 'trending' && r.trend_direction ? (
                        <span className="xp__trend">
                          {TREND_LABEL[r.trend_direction] ?? r.trend_direction}
                        </span>
                      ) : null}
                    </span>
                  ),
                },
                {
                  key: 'sector', header: 'Sector', optional: true,
                  text: (r) => r.sector ?? '',
                  sort: (r) => r.sector,
                  render: (r) => (r.sector ? <SectorMark sector={r.sector} size={18} label /> : dash),
                },
                {
                  // The currency is said once, under the header, not on every row.
                  key: 'price', header: 'Price', unit: 'USD', numeric: true,
                  sort: (r) => r.price,
                  render: (r) => num(r.price),
                },
                {
                  key: 'signal', header: 'Model signal',
                  // Present on every tab, trending included. Attention and
                  // verdict are different facts and the reader needs both.
                  sort: (r) => r.model_signal,
                  render: (r) => <SignalWord signal={r.model_signal} />,
                },
                {
                  key: 'category', header: activeCategory ? sentenceCase(activeCategory.label) : 'Score', numeric: true,
                  sort: (r) => categorySort(r, active),
                  render: (r) => categoryValue(r, active),
                },
                {
                  key: 'risk', header: 'Risk',
                  // Sorted on the number, displayed as the band. Null sorts
                  // last in both directions, so an unmeasured security never
                  // heads an ascending risk column and reads as the safest.
                  sort: (r) => r.risk_score,
                  render: (r) => sentenceCase(r.risk_level),
                },
                {
                  key: 'confidence', header: 'Confidence', unit: '0-100', numeric: true,
                  sort: (r) => r.confidence,
                  render: (r) => r.confidence ?? dash,
                },
                {
                  key: 'data', header: 'Data', unit: 'complete', numeric: true,
                  sort: (r) => r.data_completeness,
                  render: (r) => pct(r.data_completeness),
                },
                {
                  key: 'why', header: 'Strongest factor', optional: true,
                  text: (r) => factorReason(r.top_positive) ?? '',
                  sort: (r) => r.top_positive,
                  render: (r) => <span className="xp__why">{factorReason(r.top_positive) ?? dash}</span>,
                },
                {
                  key: 'caution', header: 'Main caution', optional: true,
                  text: (r) => factorReason(r.top_caution) ?? '',
                  sort: (r) => r.top_caution,
                  render: (r) => <span className="xp__why">{factorReason(r.top_caution) ?? dash}</span>,
                },
              ]}
            />
          )}
        </div>
        {/* How to read the ranking is a footnote to the table, not a card of
            its own. */}
        {!loading && !error && data && data.results.length ? (
          <p className="wl-note">
            A high position says where a company sits among the {data.evaluated_count} this
            system can score now. It is not a forecast, and not advice. Trending measures
            movement and attention, so a company falling hard on heavy coverage ranks high
            there and may carry a Sell signal at the same time.
            <span className="xp__versions">
              Universe {data.universe_version} · scoring {data.scoring_version.replace(/^scoring-/, '')}
              {data.data_as_of ? ` · prices as of ${data.data_as_of}` : ''}
            </span>
          </p>
        ) : null}
      </Panel>
    </>
  )
}

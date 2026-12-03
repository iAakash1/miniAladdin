'use client'

/**
 * The market board: what this product's own data says is moving, next to the
 * ticket that can act on it.
 *
 * Every row here comes from the same ranking snapshot the Explore page reads,
 * built from prices, fundamentals and news the product has already gathered.
 * Nothing is fetched from the broker and nothing is scored here. The board's
 * only job is to put a name in front of someone who is deciding what to trade
 * and to make trading it one click.
 *
 * Trending is the rule that most needs saying out loud. It measures movement
 * and attention, so a stock falling hard on heavy coverage belongs at the top
 * of it. That is why the model's own signal sits in the same row, always, and
 * is never replaced by the trend: a reader who saw only the first half would
 * be misled by the layout rather than the data. A row's Buy does exactly one
 * thing, which is to fill in the ticket. It places nothing.
 */

import { useEffect, useId, useState, type ReactNode } from 'react'

import { StateBlock, Status, Value } from '@/components/system'
import CompanyIdentity from '@/components/visual/CompanyIdentity'
import {
  fetchExplore, signalTone,
  type CategoryKey, type ExploreResponse, type ExploreRow,
} from '@/lib/explore'
import { readerError } from '@/lib/failure'
import { formatDay } from '@/lib/quantity'

/** How many names a lens shows. A short list is read; a long one is scrolled past. */
const ROWS = 8

const DIRECTION: Record<string, { word: string; tone: 'up' | 'down' | 'flat' }> = {
  trending_up: { word: 'Up', tone: 'up' },
  trending_down: { word: 'Down', tone: 'down' },
  high_attention: { word: 'In focus', tone: 'flat' },
}

interface Lens {
  key: CategoryKey
  label: string
  /** What this ordering measures, in a sentence, and what it does not. */
  about: string
  /** The column the lens is ordered by. */
  measure: string
  score: (row: ExploreRow) => number | null
  /** A second column that explains the first. */
  context: { head: string; cell: (row: ExploreRow) => ReactNode }
}

const sectorCell = (row: ExploreRow): ReactNode => (
  row.sector ? <span className="mb__sector">{row.sector}</span> : <span className="sys-null">—</span>
)

const LENSES: Lens[] = [
  {
    key: 'trending',
    label: 'Trending',
    about: 'Recent price movement and attention. Not a recommendation: a stock falling hard on heavy coverage can lead this list, which is why the model’s own signal is shown beside it.',
    measure: 'Trend',
    score: (r) => r.trend_score,
    context: {
      head: 'Direction',
      cell: (r) => {
        const d = r.trend_direction ? DIRECTION[r.trend_direction] : undefined
        return d
          ? <span className="mb__dir" data-tone={d.tone}>{d.word}</span>
          : <span className="sys-null">—</span>
      },
    },
  },
  {
    key: 'overall',
    label: 'Top ranked',
    about: 'The model’s overall score: signal strength, weighted by how confident, how risky and how complete the evidence is.',
    measure: 'Score',
    score: (r) => r.overall_rank,
    context: { head: 'Sector', cell: sectorCell },
  },
  {
    key: 'momentum',
    label: 'Momentum',
    about: 'The scoring engine’s momentum sleeve, ranked across every security the product follows.',
    measure: 'Momentum',
    score: (r) => r.momentum_percentile,
    context: { head: 'Sector', cell: sectorCell },
  },
  {
    key: 'news_buzz',
    label: 'In the news',
    about: 'How much is being written about a company. Volume of coverage, not whether it is good news.',
    measure: 'Coverage',
    score: (r) => r.news_buzz,
    context: { head: 'Sector', cell: sectorCell },
  },
]

export type BoardLoader = (category: CategoryKey) => Promise<ExploreResponse>

const LIVE_LOAD: BoardLoader = (category) => fetchExplore({ category, limit: ROWS })

type Read =
  | { lens: CategoryKey; attempt: number; response: ExploreResponse }
  | { lens: CategoryKey; attempt: number; error: string }

export default function MarketBoard({
  onBuy, load = LIVE_LOAD,
}: {
  /** Called with a symbol when its row's Buy is pressed. Fills in the ticket, nothing more. */
  onBuy: (symbol: string) => void
  load?: BoardLoader
}) {
  const [lensKey, setLensKey] = useState<CategoryKey>('trending')
  const [attempt, setAttempt] = useState(0)
  const [read, setRead] = useState<Read | null>(null)
  const ids = useId()
  const lens = LENSES.find((l) => l.key === lensKey) ?? LENSES[0]

  // Answers are kept with the lens and the attempt they belong to, so a slow
  // reply for the lens someone just left can never be shown under the new one.
  useEffect(() => {
    let alive = true
    load(lensKey)
      .then((response) => { if (alive) setRead({ lens: lensKey, attempt, response }) })
      .catch((e: Error) => { if (alive) setRead({ lens: lensKey, attempt, error: readerError(e.message) }) })
    return () => { alive = false }
  }, [lensKey, attempt, load])

  const current = read && read.lens === lensKey && read.attempt === attempt ? read : null
  const response = current && 'response' in current ? current.response : null

  const onTabKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const at = LENSES.findIndex((l) => l.key === lensKey)
    const next =
      e.key === 'ArrowRight' ? (at + 1) % LENSES.length
        : e.key === 'ArrowLeft' ? (at - 1 + LENSES.length) % LENSES.length
          : e.key === 'Home' ? 0
            : e.key === 'End' ? LENSES.length - 1
              : -1
    if (next < 0) return
    e.preventDefault()
    setLensKey(LENSES[next].key)
    document.getElementById(`${ids}-${LENSES[next].key}`)?.focus()
  }

  return (
    <section className="mb" aria-label="Market board">
      <div className="mb__bar">
        <h2 className="mb__title">Market</h2>
        <div className="sys-tabs mb__tabs" role="tablist" aria-label="Rank stocks by">
          {LENSES.map((l) => (
            <button
              key={l.key}
              id={`${ids}-${l.key}`}
              type="button"
              role="tab"
              className="sys-tab"
              aria-selected={lensKey === l.key}
              aria-controls={`${ids}-panel`}
              tabIndex={lensKey === l.key ? 0 : -1}
              onClick={() => setLensKey(l.key)}
              onKeyDown={onTabKey}
            >
              {l.label}
            </button>
          ))}
        </div>
        <div className="mb__asof">
          {response ? (
            <>
              <span>Prices as of {formatDay(response.data_as_of)}</span>
              {response.stale ? <Status state="stale" label="STALE" title={response.stale_reason ?? undefined} /> : null}
            </>
          ) : null}
        </div>
      </div>

      <p className="mb__about">{lens.about}</p>

      <div id={`${ids}-panel`} role="tabpanel" aria-labelledby={`${ids}-${lensKey}`} className="mb__body desk__panel">
        {!current ? (
          <StateBlock state="waking" title="Reading the rankings" detail="cached snapshot" />
        ) : 'error' in current ? (
          <div className="mb__state">
            <StateBlock state="unavailable" title="Rankings unavailable" detail={`${current.error}. Searching and trading from the ticket still work.`} />
            <button type="button" className="sys-btn sys-btn--xs" onClick={() => setAttempt((a) => a + 1)}>Try again</button>
          </div>
        ) : current.response.results.length === 0 ? (
          <div className="mb__state">
            <StateBlock state="recorded" title="Nothing to show" detail="No security cleared the eligibility policy for this ordering." />
          </div>
        ) : (
          <div className="sys-scroll-x">
            <table className="sys-table sys-table--compact mb__table" aria-label={`${lens.label} stocks`}>
              <thead>
                <tr>
                  <th scope="col">Company</th>
                  <th scope="col" className="num">Price</th>
                  <th scope="col" className="num">{lens.measure}</th>
                  <th scope="col">{lens.context.head}</th>
                  <th scope="col">Model signal</th>
                  <th scope="col" className="desk__act-col"><span className="sys-sr-only">Buy</span></th>
                </tr>
              </thead>
              <tbody>
                {current.response.results.map((row) => {
                  const score = lens.score(row)
                  return (
                    <tr key={row.symbol}>
                      <td>
                        <CompanyIdentity
                          symbol={row.symbol} name={row.company_name} size="sm"
                          href={`/company/${encodeURIComponent(row.symbol)}`}
                        />
                      </td>
                      <td className="num"><Value value={row.price} kind="currency" /></td>
                      <td className="num">
                        <span className="mb__score">
                          {score !== null ? (
                            <span className="mb__meter" aria-hidden>
                              <span className="mb__meter-fill" style={{ width: `${Math.max(0, Math.min(100, score))}%` }} />
                            </span>
                          ) : null}
                          <Value value={score} kind="score" digits={0} signed={false} />
                        </span>
                      </td>
                      <td>{lens.context.cell(row)}</td>
                      <td>
                        {/* Adjacent on every lens, never substituted for the ordering. */}
                        <span
                          className="xp__signal" data-tone={signalTone(row.model_signal)}
                          title="The model’s own view, shown beside the ranking and never replaced by it."
                        >
                          {row.model_signal ?? '—'}
                        </span>
                      </td>
                      <td className="desk__acts">
                        <button
                          type="button" className="sys-btn sys-btn--xs"
                          aria-label={`Buy ${row.symbol}`}
                          onClick={() => onBuy(row.symbol)}
                        >
                          Buy
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}

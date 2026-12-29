'use client'

import { Badge, Panel, StateBlock, Status, Strip, Value } from '@/components/system'
import { Segmented, Toolbar } from '@/components/system/composition'
import { plainWords } from '@/components/system/state-meaning'
import { useEffect, useMemo, useRef, useState } from 'react'
import Skeleton from '@/components/ui/Skeleton'
import { FACTOR_NAMES } from '@/lib/factorGlossary'
import { diffSnapshots, useAllHistory } from '@/lib/history'
import ConfirmButton from '@/components/ui/ConfirmButton'
import CompanyIdentity from '@/components/visual/CompanyIdentity'
import SymbolSpark from '@/components/visual/SymbolSpark'
import { ConfidenceBar, SignalWord } from '@/components/ui/DataMarks'
import { notify } from '@/components/ui/Toasts'
import Tooltip from '@/components/ui/Tooltip'
import { timeAgo, fmtSigned } from '@/lib/format'
import PositionsPanel from '@/components/terminal/PositionsPanel'
import PortfolioIntelligence from '@/components/terminal/PortfolioIntelligence'
import { refreshQuotes } from '@/lib/quote-hub'
import { useQuotes } from '@/lib/use-quotes'
import { useResearchHistory } from '@/lib/use-research-history'
import {
  SUGGESTED_LISTS,
  type Watchlist,
  addTicker,
  createWatchlist,
  deleteWatchlist,
  refreshWatchlists,
  removeTicker,
  useWatchlists,
  useWatchlistsStatus,
} from '@/lib/watchlists'

const VERDICT_ORDER = ['Strong Sell', 'Sell', 'Hold', 'Buy', 'Strong Buy']

/** How current a stored analysis is.
 *
 *  A watchlist is only useful if you can see at a glance which rows you can
 *  still trust. The boundary is one week: analyses are recomputed on demand,
 *  not on a schedule, so anything older has seen a week of price action it
 *  never saw. */
function isStale(ts: string): boolean {
  const age = Date.now() - new Date(ts).getTime()
  return Number.isNaN(age) || age >= 7 * 86_400_000
}

/** Where each kind of data is kept, in plain words. */
const STORAGE_ROWS: Array<{ label: string; detail: string }> = [
  { label: 'Watchlists', detail: 'Saved to your account, so they follow you to any device you sign in on.' },
  { label: 'Positions', detail: 'Shares and average cost, saved to your account like watchlists.' },
  { label: 'Research runs and saved reports', detail: 'Every finished research run is saved to your account. Browse it in the Research log.' },
  { label: 'Changes between runs', detail: 'Since last run compares runs opened in this browser, so it is kept in this browser only.' },
  { label: 'Prices', detail: 'Read live from the data providers, shared with every other panel showing the same company, and read again every 30 seconds or when you press Refresh prices. Never stored between visits.' },
  { label: 'Written summaries', detail: 'Kept on the server for five minutes so the same request is not run twice. The full report is saved with each research run.' },
]

/** Where the data on this page is kept. */
function StorageStatus() {
  return (
    <Panel title="Where this is kept">
      <table className="sys-table sys-table--kv">
        <tbody>
          {STORAGE_ROWS.map((row) => (
            <tr key={row.label}><td>{row.label}</td><td>{row.detail}</td></tr>
          ))}
        </tbody>
      </table>
    </Panel>
  )
}

export type SortKey =
  | 'ticker' | 'price' | 'change_1d' | 'change_1w' | 'verdict' | 'confidence' | 'analyzed'

export interface SortState { key: SortKey | null; dir: 'asc' | 'desc' }

interface SortableRow {
  ticker: string
  quote?: { price?: number | null; change_1d?: number | null; change_1w?: number | null }
  latest: { verdict: string; confidence: number | null; ts: string } | null
}

/** Value a column sorts on. `null` means "no value", and null always sorts
 *  last regardless of direction — a row with no analysis is not "the
 *  smallest", it is absent, and burying it under ascending confidence would
 *  hide exactly the rows that need attention. */
function sortValue(row: SortableRow, key: SortKey): number | string | null {
  switch (key) {
    case 'ticker': return row.ticker
    case 'price': return row.quote?.price ?? null
    case 'change_1d': return row.quote?.change_1d ?? null
    case 'change_1w': return row.quote?.change_1w ?? null
    case 'verdict': return row.latest ? VERDICT_ORDER.indexOf(row.latest.verdict) : null
    case 'confidence': return row.latest?.confidence ?? null
    case 'analyzed': return row.latest ? new Date(row.latest.ts).getTime() : null
    default: return null
  }
}

/** Stable sort by column. Returns the input untouched when no column is
 *  active, so the default verdict/confidence ranking survives. */
export function sortRows<T extends SortableRow>(rows: T[], sort: SortState): T[] {
  if (!sort.key) return rows
  const key = sort.key
  const sign = sort.dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const av = sortValue(a, key)
    const bv = sortValue(b, key)
    if (av === null && bv === null) return 0
    if (av === null) return 1          // absent rows sink, both directions
    if (bv === null) return -1
    if (typeof av === 'string' || typeof bv === 'string') {
      return sign * String(av).localeCompare(String(bv))
    }
    return sign * (av - bv)
  })
}

/** Click cycles: unsorted -> desc -> asc -> unsorted. Descending first
 *  because every column here is one people read "biggest first". */
export function nextSort(current: SortState, key: SortKey): SortState {
  if (current.key !== key) return { key, dir: 'desc' }
  if (current.dir === 'desc') return { key, dir: 'asc' }
  return { key: null, dir: 'desc' }
}

/** A column header that sorts, drawn like every other sortable table header.
 *
 *  `aria-sort` is what a screen reader announces, so it carries the state
 *  rather than the arrow glyph. */
function SortHeader({
  col, sort, onSort, num, children,
}: {
  col: SortKey
  sort: SortState
  onSort: (next: SortState) => void
  num?: boolean
  children: React.ReactNode
}) {
  const active = sort.key === col
  return (
    <th
      scope="col"
      className={num ? 'num' : undefined}
      aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <span
        className="sys-th-sort sys-focusable"
        role="button"
        tabIndex={0}
        data-sorted={active ? sort.dir : undefined}
        onClick={() => onSort(nextSort(sort, col))}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onSort(nextSort(sort, col))
          }
        }}
      >
        {children}
        <span className="caret" aria-hidden>{active ? (sort.dir === 'asc' ? '▲' : '▼') : '▾'}</span>
      </span>
    </th>
  )
}

export default function PortfolioView() {
  const lists = useWatchlists()
  const wlStatus = useWatchlistsStatus()
  const history = useAllHistory()
  // Company names from the account's research record — a database read.
  const research = useResearchHistory()
  const [activeId, setActiveId] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  // Naming a new list opens from one button, so an empty field and a greyed
  // Create button are not the first thing on the page.
  const [naming, setNaming] = useState(false)
  // Closing the name field returns focus to the button that opened it, rather
  // than dropping it to the page when the field unmounts.
  const newListRef = useRef<HTMLButtonElement>(null)
  const wasNaming = useRef(false)
  useEffect(() => {
    if (wasNaming.current && !naming) newListRef.current?.focus()
    wasNaming.current = naming
  }, [naming])
  const [addSymbol, setAddSymbol] = useState('')
  const [sort, setSort] = useState<SortState>({ key: null, dir: 'desc' })

  const active: Watchlist | null =
    lists.find((list) => list.id === activeId) ?? lists[0] ?? null

  /* This list reads prices from the shared hub rather than fetching its own.
     It used to fetch once on mount and never again, so a watchlist left open
     kept quoting a price the watchlist panel elsewhere had already replaced.
     Two surfaces disagreeing about the last trade of one security is not a
     cosmetic problem. */
  const { quotes, at: quotesFetchedAt, loading: loadingQuotes } =
    useQuotes(active?.tickers ?? [])


  /* ── ranking: analyzed first (verdict rank, then confidence), then by 1w momentum ── */
  const rows = useMemo(() => {
    if (!active) return []
    return active.tickers
      .map((ticker) => {
        const timeline = history[ticker] ?? []
        const local = timeline[timeline.length - 1] ?? null
        const previous = timeline.length >= 2 ? timeline[timeline.length - 2] : null
        const diff = local && previous ? diffSnapshots(previous, local) : null
        // The account's research record, not only this browser's. Home's
        // watchlist read the server record and this page read local storage,
        // so one AAPL was "Buy 33" there and "not analyzed" here. The newer
        // of the two runs is shown; the change columns still need the local
        // snapshots, which carry the factor detail the record does not.
        const recorded = research.latest(ticker)
        const recordedView = recorded ? {
          ts: recorded.created_at,
          verdict: recorded.verdict,
          confidence: recorded.confidence,
          riskLevel: recorded.risk_level,
        } : null
        const latest = local && (!recordedView || Date.parse(local.ts) >= Date.parse(recordedView.ts))
          ? { ts: local.ts, verdict: local.verdict, confidence: local.confidence as number | null, riskLevel: local.riskLevel }
          : recordedView
        return { ticker, quote: quotes[ticker], latest, previous, diff, runsHere: timeline.length }
      })
      .sort((a, b) => {
        const aRank = a.latest ? VERDICT_ORDER.indexOf(a.latest.verdict) : -1
        const bRank = b.latest ? VERDICT_ORDER.indexOf(b.latest.verdict) : -1
        if (aRank !== bRank) return bRank - aRank
        if (a.latest && b.latest) return (b.latest.confidence ?? 0) - (a.latest.confidence ?? 0)
        return (b.quote?.change_1w ?? -999) - (a.quote?.change_1w ?? -999)
      })
  }, [active, history, quotes, research])

  const sortedRows = useMemo(() => sortRows(rows, sort), [rows, sort])

  /* ── store not ready yet: loading / unreachable ── */
  if (lists.length === 0 && (wlStatus === 'idle' || wlStatus === 'loading')) {
    return <Panel title="Watchlists" state="waking"><StateBlock state="waking" title="Loading your watchlists" /></Panel>
  }
  if (lists.length === 0 && wlStatus === 'error') {
    return (
      <Panel title="Watchlists" state="unavailable">
        <StateBlock
          state="unavailable"
          title="Watchlists could not be loaded"
          detail="The server did not answer. Your lists are saved there and are safe."
        >
          <span>
            <button type="button" className="sys-btn" onClick={() => refreshWatchlists()}>
              Try again
            </button>
          </span>
        </StateBlock>
      </Panel>
    )
  }

  /* ── no lists yet: suggestions ── */
  if (lists.length === 0) {
    return (
      <Panel title="Start a watchlist" subtitle="Lists are saved to your account and follow you to any device" flush>
        <form
          className="wl-bar"
          onSubmit={(event) => {
            event.preventDefault()
            if (newName.trim()) {
              void createWatchlist(newName)
              setNewName('')
            }
          }}
        >
          <label htmlFor="new-list" className="visually-hidden">New watchlist name</label>
          <input
            id="new-list"
            className="sys-input"
            placeholder="Name a new list"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
          />
          <button type="submit" className="sys-btn" disabled={!newName.trim()}>
            Create list
          </button>
        </form>
        <div className="sys-scroll-x">
          <table className="sys-table">
            <caption className="visually-hidden">Suggested watchlists</caption>
            <thead>
              <tr>
                <th scope="col">Suggested list</th>
                <th scope="col">Companies</th>
                <th scope="col" className="num"><span className="visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {SUGGESTED_LISTS.map((suggestion) => (
                <tr key={suggestion.name}>
                  <td>{suggestion.name}</td>
                  <td className="sys-mono">{suggestion.tickers.join(', ')}</td>
                  <td className="num">
                    <button
                      type="button"
                      className="sys-btn sys-btn--ghost sys-btn--xs"
                      aria-label={`Create the ${suggestion.name} list`}
                      onClick={() => void createWatchlist(suggestion.name, suggestion.tickers)}
                    >
                      Create
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    )
  }

  const researched = rows.filter((r) => r.latest).length

  return (
    <>
      <Strip metrics={[
        { label: 'Lists', value: lists.length, kind: 'count' },
        { label: active ? `Companies in ${active.name}` : 'Companies', value: rows.length, kind: 'count' },
        { label: 'Researched', value: researched, kind: 'count' },
      ]} />

      {/* Which list, and naming another. The switcher appears once there is a
          choice to make (the one list's name is its panel's title), and the
          name field once New list asks for it. */}
      {lists.length > 1 || naming ? (
      <Toolbar>
        {lists.length > 1 ? (
          <Segmented
            label="Watchlists"
            value={active?.id ?? ''}
            onChange={(id) => setActiveId(id)}
            options={lists.map((list) => ({
              value: list.id,
              label: list.name,
              title: `${list.tickers.length} ${list.tickers.length === 1 ? 'company' : 'companies'}`,
            }))}
          />
        ) : null}
        {naming ? (
          <form
            className="sys-toolbar-group"
            onSubmit={(event) => {
              event.preventDefault()
              if (newName.trim()) {
                void createWatchlist(newName).then((created) => {
                  if (created) setActiveId(created.id)
                })
                setNewName('')
                setNaming(false)
              }
            }}
          >
            <label htmlFor="another-list" className="visually-hidden">New watchlist name</label>
            <input
              id="another-list"
              className="sys-input"
              placeholder="New list name"
              value={newName}
              // Opened by the button beside it, so the field takes the focus it was opened for.
              autoFocus
              onChange={(event) => setNewName(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Escape') { setNaming(false); setNewName('') } }}
            />
            <button type="submit" className="sys-btn" disabled={!newName.trim()}>Create</button>
            <button type="button" className="sys-btn sys-btn--ghost" onClick={() => { setNaming(false); setNewName('') }}>Cancel</button>
          </form>
        ) : null}
      </Toolbar>
      ) : null}

      {active && (
        <Panel
          title={active.name}
          subtitle={`${rows.length} ${rows.length === 1 ? 'company' : 'companies'}, ranked by signal then confidence`}
          flush
          actions={
            <>
              <button ref={newListRef} type="button" className="sys-btn sys-btn--ghost sys-btn--xs" onClick={() => setNaming(true)} disabled={naming}>
                New list
              </button>
              <ConfirmButton
                className="sys-btn sys-btn--ghost sys-btn--xs"
                description={`Delete the watchlist ${active.name} and all ${active.tickers.length} of its tickers`}
                confirmLabel="Delete list?"
                onConfirm={() => {
                  deleteWatchlist(active.id)
                  setActiveId(null)
                }}
              >
                Delete list
              </ConfirmButton>
            </>
          }
        >
          <form
            className="wl-bar"
            onSubmit={(event) => {
              event.preventDefault()
              const symbol = addSymbol.trim().toUpperCase()
              if (symbol) {
                // Adding already succeeded silently — the row appeared and
                // nothing said so, which is indistinguishable from a slow
                // network when the list is long enough to scroll.
                const duplicate = active.tickers.includes(symbol)
                addTicker(active.id, symbol)
                setAddSymbol('')
                notify(
                  duplicate ? `${symbol} is already in ${active.name}` : `${symbol} added to ${active.name}`,
                  duplicate ? 'warn' : 'ok',
                )
              }
            }}
          >
            <label htmlFor="add-ticker" className="visually-hidden">Add ticker to {active.name}</label>
            <input
              id="add-ticker"
              className="sys-input"
              placeholder="Add a ticker"
              maxLength={8}
              value={addSymbol}
              onChange={(event) => setAddSymbol(event.target.value.toUpperCase().replace(/[^A-Z.^-]/g, ''))}
            />
            <button type="submit" className="sys-btn" disabled={!addSymbol.trim()}>
              Add to {active.name}
            </button>
            <span className="wl-bar__end">
              {/* Bound to an actual in-flight read, so it stops when the work does. */}
              {loadingQuotes ? (
                <span className="sys-meta" role="status">Reading prices</span>
              ) : quotesFetchedAt ? (
                <span className="sys-meta">Prices updated {timeAgo(quotesFetchedAt)}</span>
              ) : null}
              <button
                type="button"
                className="sys-btn sys-btn--ghost"
                onClick={() => refreshQuotes()}
                disabled={loadingQuotes || active.tickers.length === 0}
              >
                {loadingQuotes ? 'Refreshing…' : 'Refresh prices'}
              </button>
            </span>
          </form>

          {active.tickers.length === 0 ? (
            <p className="sys-empty wl-empty">
              {active.name} is empty. Add a ticker above. Researched companies are ranked by
              signal and confidence, the rest by their change over the week.
            </p>
          ) : (
            <div className="sys-scroll-x">
              <table className="sys-table wl-table">
                <caption className="visually-hidden">
                  {active.name} watchlist, ranked by signal then confidence
                </caption>
                <thead>
                  <tr>
                    <SortHeader col="ticker" sort={sort} onSort={setSort}>Company</SortHeader>
                    <SortHeader col="price" sort={sort} onSort={setSort} num>Last</SortHeader>
                    <SortHeader col="change_1d" sort={sort} onSort={setSort} num>1D</SortHeader>
                    <SortHeader col="change_1w" sort={sort} onSort={setSort} num>1W</SortHeader>
                    <th scope="col">3 months</th>
                    <SortHeader col="verdict" sort={sort} onSort={setSort}>Signal</SortHeader>
                    <th scope="col">Since last run</th>
                    <SortHeader col="confidence" sort={sort} onSort={setSort} num>Confidence</SortHeader>
                    <th scope="col">Risk</th>
                    <SortHeader col="analyzed" sort={sort} onSort={setSort}>Last research</SortHeader>
                    <th scope="col" className="num"><span className="visually-hidden">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.map(({ ticker, quote, latest, previous, diff, runsHere }) => {
                    const moved = diff && (diff.verdictChanged || Math.abs(diff.confidenceDelta) >= 3)
                    // Why the run changed, in words: the confidence move, the
                    // composite move and the factors that moved most.
                    const why = moved && diff ? [
                      `Confidence ${fmtSigned(diff.confidenceDelta, 0)} points`,
                      diff.scoreDelta !== null ? `Composite score ${fmtSigned(diff.scoreDelta, 3)}` : null,
                      ...diff.topDrivers.slice(0, 3).map((driver) =>
                        `${FACTOR_NAMES[driver.name] ?? driver.name} ${driver.before.toFixed(2)} → ${driver.after.toFixed(2)}`),
                    ].filter(Boolean).join('. ') : undefined
                    return (
                      <tr key={ticker}>
                        <td>
                          <CompanyIdentity
                            symbol={ticker}
                            name={research.latest(ticker)?.company_name}
                            size="sm"
                            href={`/company/${encodeURIComponent(ticker)}`}
                          />
                        </td>
                        <td className="num">
                          {loadingQuotes && !quote ? <Skeleton width={54} height={14} /> :
                            <Value value={quote?.price ?? null} kind="currency" />}
                        </td>
                        <td className="num"><Value value={quote?.change_1d ?? null} kind="percent" digits={2} signed tone /></td>
                        <td className="num"><Value value={quote?.change_1w ?? null} kind="percent" digits={2} signed tone /></td>
                        <td><SymbolSpark values={quote?.closes ?? (quotesFetchedAt ? [] : undefined)} width={84} height={20} /></td>
                        <td>
                          {latest ? <SignalWord signal={plainWords(latest.verdict)} /> : <span className="wl-dim">not researched</span>}
                        </td>
                        <td>
                          {/* Against the run before it. With no earlier run there
                              is nothing to compare, which is a dash, not "unchanged". */}
                          {diff?.verdictChanged && previous ? (
                            <span className="wl-change">
                              <Badge tone={diff.direction === 'upgrade' ? 'pass' : 'fail'}>
                                {diff.direction === 'upgrade' ? 'Upgrade' : 'Downgrade'}
                              </Badge>
                              <span className="wl-dim">from {plainWords(previous.verdict).toLowerCase()}</span>
                              <Tooltip label={`Why ${ticker} changed`}>{why}</Tooltip>
                            </span>
                          ) : moved && diff ? (
                            <span className="wl-change">
                              <Badge>{`Confidence ${fmtSigned(diff.confidenceDelta, 0)}`}</Badge>
                              <Tooltip label={`Why ${ticker} changed`}>{why}</Tooltip>
                            </span>
                          ) : diff ? (
                            <span className="wl-dim">unchanged</span>
                          ) : (
                            <span
                              className="sys-null"
                              title={!latest ? 'Not researched' : runsHere ? 'Only one research run opened in this browser' : 'No research run opened in this browser yet'}
                            >—</span>
                          )}
                        </td>
                        <td className="num">
                          <ConfidenceBar value={latest?.confidence} />
                        </td>
                        <td>
                          {latest?.riskLevel ? plainWords(latest.riskLevel.toLowerCase()) : <span className="sys-null">—</span>}
                        </td>
                        <td>
                          {!latest ? (
                            <span className="wl-dim">never</span>
                          ) : isStale(latest.ts) ? (
                            <Status state="stale" label={timeAgo(latest.ts)} title="Researched more than a week ago" />
                          ) : (
                            <span className="wl-dim">{timeAgo(latest.ts)}</span>
                          )}
                        </td>
                        <td className="num">
                          {/* Shown with the row under the pointer or in focus, as a
                              table's row actions are, so five rows are not five
                              "Remove" words. */}
                          <span className="sys-row-actions">
                          <ConfirmButton
                            className="sys-btn sys-btn--ghost sys-btn--xs"
                            description={`Remove ${ticker} from ${active.name}`}
                            confirmLabel="Remove?"
                            onConfirm={() => {
                              removeTicker(active.id, ticker)
                              notify(`${ticker} removed from ${active.name}`)
                            }}
                          >
                            Remove
                          </ConfirmButton>
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="wl-note">
            Signal, confidence and risk come from your latest research run: the newer of the one saved
            to your account and the one opened in this browser. Since last run compares the last two
            runs opened in this browser. Trends are three months of daily closes.
          </p>
        </Panel>
      )}

      {active && (
        <>
          <PositionsPanel />

          {/* Book-level figures sit under the positions they are computed
              from, so the reader has already seen the holdings the
              concentration is about. */}
          <PortfolioIntelligence />

          <StorageStatus />
        </>
      )}
    </>
  )
}

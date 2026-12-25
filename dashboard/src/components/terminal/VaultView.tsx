'use client'

import { Badge, Panel, StateBlock } from '@/components/system'
import { TableSkeleton, Toolbar, ToolbarGroup, ToolbarSpacer } from '@/components/system/composition'
import { SignalWord } from '@/components/ui/DataMarks'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Fragment, useCallback, useEffect, useState } from 'react'
import AiPanel from '@/components/terminal/AiPanel'
import CompanyBand from '@/components/terminal/CompanyBand'
import QuantPanel from '@/components/terminal/QuantPanel'
import { normalizeAnalysis } from '@/lib/api'
import ConfirmButton from '@/components/ui/ConfirmButton'
import CompanyMark from '@/components/ui/CompanyMark'
import { Segmented } from '@/components/ui/Controls'
import { fmtDate, timeAgo, fmtSigned } from '@/lib/format'
import {
  type CompareResult,
  type HistoryFilters,
  type HistoryItem,
  type HistoryPage,
  type SavedReport,
  deleteHistory,
  deleteSavedReport,
  fetchComparison,
  fetchHistory,
  fetchHistoryDetail,
  fetchSavedReports,
  saveReport,
  updateSavedReport,
} from '@/lib/persistence'
import type { Analysis, RawResearchResponse } from '@/lib/types'

const VERDICTS = ['Strong Buy', 'Buy', 'Hold', 'Sell', 'Strong Sell']
const PAGE_SIZE = 20

/** Names the filters actually in force, so an empty result says which
 *  constraint produced it rather than a generic "nothing found". */
function describeFilters(filters: HistoryFilters): string {
  const parts: string[] = []
  if (filters.q) parts.push(`matching “${filters.q}”`)
  if (filters.verdict) parts.push(`with a ${filters.verdict} signal`)
  if (filters.from && filters.to) parts.push(`between ${filters.from} and ${filters.to}`)
  else if (filters.from) parts.push(`on or after ${filters.from}`)
  else if (filters.to) parts.push(`on or before ${filters.to}`)
  if (parts.length === 0) return 'for the current filters'
  if (parts.length === 1) return parts[0]
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/** Runs collapsed by ticker, newest group first.
 *
 *  A vault accumulates many runs of the same company — re-analysing NVDA
 *  six times produces six rows that read as six findings when they are one
 *  company's history. Grouping turns the list into "what have I researched"
 *  instead of "what did I click", and makes a verdict that moved between
 *  runs visible without opening the comparison view.
 *
 *  Order within a group is preserved from the server (already sorted), and
 *  groups are ordered by their most recent run so the list still reads
 *  newest-first at the top level. */
export function groupByTicker<T extends { ticker: string; created_at: string }>(
  items: T[],
): Array<{ ticker: string; runs: T[] }> {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const bucket = groups.get(item.ticker)
    if (bucket) bucket.push(item)
    else groups.set(item.ticker, [item])
  }
  return [...groups.entries()]
    .map(([ticker, runs]) => ({ ticker, runs }))
    .sort((a, b) => b.runs[0].created_at.localeCompare(a.runs[0].created_at))
}

export type Mode = { view: 'history' } | { view: 'saved' } | { view: 'detail'; id: string } | { view: 'compare'; a: string; b: string }

/** Mode ↔ URL: /terminal/vault[?view=saved | ?id=… | ?compare=a,b].
 *  Every vault state is a real, bookmarkable URL and browser Back always
 *  returns to the previous vault state instead of leaving the page. */
export function modeFromParams(params: URLSearchParams): Mode {
  const id = params.get('id')
  if (id) return { view: 'detail', id }
  const compare = params.get('compare')
  if (compare && compare.includes(',')) {
    const [a, b] = compare.split(',', 2)
    if (a && b) return { view: 'compare', a, b }
  }
  return params.get('view') === 'saved' ? { view: 'saved' } : { view: 'history' }
}

export function modeToQuery(mode: Mode): string {
  switch (mode.view) {
    case 'saved':
      return '?view=saved'
    case 'detail':
      return `?id=${encodeURIComponent(mode.id)}`
    case 'compare':
      return `?compare=${encodeURIComponent(mode.a)},${encodeURIComponent(mode.b)}`
    default:
      return ''
  }
}

/**
 * Research Vault — every analysis the account has ever run, recorded
 * automatically by the backend. Search, filter, reopen any past report
 * through the same components the Analyze page uses, bookmark runs with
 * notes, and compare two runs factor-by-factor (all deltas computed
 * deterministically on the backend).
 */
export default function VaultView() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const mode = modeFromParams(new URLSearchParams(params.toString()))
  const setMode = useCallback(
    (next: Mode) => router.push(`${pathname}${modeToQuery(next)}`, { scroll: true }),
    [router, pathname],
  )
  return (
    <>
      {(mode.view === 'history' || mode.view === 'saved') && (
        <>
          {/* Two views of the same archive: every run, or the ones kept. */}
          <Toolbar>
            <Segmented<'history' | 'saved'>
              label="Research log section"
              value={mode.view}
              onChange={(view) => setMode({ view })}
              options={[
                { value: 'history', label: 'All analyses' },
                { value: 'saved', label: 'Saved reports' },
              ]}
            />
          </Toolbar>
          {mode.view === 'history' ? <HistoryBrowser onOpen={setMode} /> : <SavedBrowser onOpen={setMode} />}
        </>
      )}

      {mode.view === 'detail' && (
        <DetailView id={mode.id} onBack={() => setMode({ view: 'history' })} />
      )}
      {mode.view === 'compare' && (
        <CompareView a={mode.a} b={mode.b} onBack={() => setMode({ view: 'history' })} />
      )}
    </>
  )
}

/* ── history list ──────────────────────────────────────────────────────────── */

function HistoryBrowser({ onOpen }: { onOpen: (mode: Mode) => void }) {
  const [page, setPage] = useState<HistoryPage | null>(null)
  const [failed, setFailed] = useState(false)
  const [filters, setFilters] = useState<HistoryFilters>({ sort: 'newest', page: 1 })
  const [selected, setSelected] = useState<string[]>([])
  const [reloadKey, setReloadKey] = useState(0)
  const [grouped, setGrouped] = useState(false)

  useEffect(() => {
    let alive = true
    queueMicrotask(() => {
      if (alive) setFailed(false)
    })
    fetchHistory({ ...filters, pageSize: PAGE_SIZE })
      .then((result) => {
        if (alive) setPage(result)
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
    return () => {
      alive = false
    }
  }, [filters, reloadKey])

  const patchFilters = useCallback((patch: Partial<HistoryFilters>) => {
    setPage(null)
    setFilters((f) => ({ ...f, ...patch, page: patch.page ?? 1 }))
  }, [])

  const toggleSelect = (id: string) => {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((s) => s !== id)
        : [...current.slice(-1), id], // keep at most the previous one + this
    )
  }

  const totalPages = page ? Math.max(1, Math.ceil(page.total / PAGE_SIZE)) : 1

  // `sort` and `page` are always set, so they are not "filters" for the
  // purpose of explaining an empty result — only the four narrowing controls.
  const filtersActive = Boolean(filters.q || filters.verdict || filters.from || filters.to)
  const clearFilters = useCallback(() => {
    setPage(null)
    setFilters((f) => ({ sort: f.sort, page: 1 }))
  }, [])

  return (
    <>
      <Toolbar>
        <ToolbarGroup>
          <label htmlFor="vault-q" className="visually-hidden">Search ticker or company</label>
          <input
            id="vault-q"
            type="search"
            placeholder="Search ticker or company…"
            className="sys-input"
            style={{ width: 220 }}
            value={filters.q ?? ''}
            onChange={(e) => patchFilters({ q: e.target.value.trim() || undefined })}
          />
          {filters.q && (
            <button
              type="button"
              className="sys-btn sys-btn--ghost sys-btn--xs"
              aria-label="Clear search"
              onClick={() => patchFilters({ q: undefined })}
            >
              Clear
            </button>
          )}
        </ToolbarGroup>
        <ToolbarGroup>
          <label htmlFor="vault-verdict" className="visually-hidden">Filter by signal</label>
          <select
            id="vault-verdict"
            className="sys-input"
            value={filters.verdict ?? ''}
            onChange={(e) => patchFilters({ verdict: e.target.value || undefined })}
          >
            <option value="">All signals</option>
            {VERDICTS.map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </ToolbarGroup>
        <ToolbarGroup>
          <label htmlFor="vault-from" className="sys-label">From</label>
          <input
            id="vault-from"
            className="sys-input num"
            type="date"
            value={filters.from ?? ''}
            onChange={(e) => patchFilters({ from: e.target.value || undefined })}
          />
          <label htmlFor="vault-to" className="sys-label">To</label>
          <input
            id="vault-to"
            className="sys-input num"
            type="date"
            value={filters.to ?? ''}
            onChange={(e) => patchFilters({ to: e.target.value || undefined })}
          />
        </ToolbarGroup>
        <ToolbarGroup>
          <label htmlFor="vault-sort" className="visually-hidden">Sort</label>
          <select
            id="vault-sort"
            className="sys-input"
            value={filters.sort}
            onChange={(e) => patchFilters({ sort: e.target.value as HistoryFilters['sort'] })}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="confidence">By confidence</option>
          </select>
          {/* Runs listed one by one, or gathered under their company. */}
          <Segmented<'list' | 'ticker'>
            label="Arrange runs"
            value={grouped ? 'ticker' : 'list'}
            onChange={(next) => setGrouped(next === 'ticker')}
            options={[
              { value: 'list', label: 'One list' },
              { value: 'ticker', label: 'By ticker' },
            ]}
          />
        </ToolbarGroup>
        <ToolbarSpacer />
        {selected.length === 2 ? (
          <button
            type="button"
            className="sys-btn sys-btn--primary"
            onClick={() => onOpen({ view: 'compare', a: selected[0], b: selected[1] })}
          >
            Compare selected
          </button>
        ) : page !== null && page.items.length > 1 ? (
          <span className="sys-meta">Tick two runs to compare which factors moved</span>
        ) : null}
      </Toolbar>

      {failed ? (
        <Panel title="Analyses" state="unavailable">
          <StateBlock
            state="unavailable"
            title="Your research log could not be loaded"
            detail="Nothing is lost: your runs are saved on the server. Try again in a moment."
          >
            <div>
              <button type="button" className="sys-btn" onClick={() => setReloadKey((k) => k + 1)}>
                Try again
              </button>
            </div>
          </StateBlock>
        </Panel>
      ) : page === null ? (
        <Panel title="Analyses">
          <TableSkeleton rows={3} columns={6} />
        </Panel>
      ) : page.items.length === 0 ? (
        /* Two different nothings. A vault that is genuinely empty needs a
           pointer to Research; a vault whose filters happen to exclude
           everything needs the filters cleared — telling someone with 43
           stored runs that they have none is both wrong and a dead end. */
        <Panel title="Analyses">
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 'var(--d-2)' }}>
            {filtersActive ? (
              <>
                <p className="sys-empty">
                  No analyses match these filters. Nothing recorded {describeFilters(filters)}. Widen the
                  range or clear the filters to see your full history.
                </p>
                <button type="button" className="sys-btn" onClick={clearFilters}>
                  Clear filters
                </button>
              </>
            ) : (
              <>
                <p className="sys-empty">
                  No analyses yet. Open a company to run an analysis. Every finished run is saved here,
                  with its full report and scorecard.
                </p>
                <Link href="/terminal/command" className="sys-btn">
                  Find a company
                </Link>
              </>
            )}
          </div>
        </Panel>
      ) : (
        <Panel
          title="Analyses"
          subtitle={`${page.total} analyses · page ${page.page} of ${totalPages}`}
          flush
          actions={
            <>
              <button
                type="button"
                className="sys-btn sys-btn--ghost sys-btn--xs"
                disabled={page.page <= 1}
                onClick={() => patchFilters({ page: page.page - 1 })}
              >
                Previous
              </button>
              <button
                type="button"
                className="sys-btn sys-btn--ghost sys-btn--xs"
                disabled={page.page >= totalPages}
                onClick={() => patchFilters({ page: page.page + 1 })}
              >
                Next
              </button>
            </>
          }
        >
          <div className="sys-scroll-x">
            <table className="sys-table" style={{ minWidth: 760 }}>
              <caption className="visually-hidden">Recorded analyses</caption>
              <thead>
                <tr>
                  <th scope="col"><span className="visually-hidden">Select for comparison</span></th>
                  <th scope="col">When</th>
                  <th scope="col">Ticker</th>
                  <th scope="col">Company</th>
                  <th scope="col">Signal</th>
                  <th scope="col" className="num">Confidence</th>
                  <th scope="col" className="num">Score</th>
                  <th scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {grouped
                  ? groupByTicker(page.items).map((group) => (
                      <Fragment key={group.ticker}>
                        <tr className="vault-group">
                          <th scope="rowgroup" colSpan={8}>
                            {/* The group header is the one row in the archive
                                that names a company rather than a run, so it
                                carries the company's mark. */}
                            <span className="vault-group__line">
                              <CompanyMark ticker={group.ticker} size={20} />
                              <span className="mono">{group.ticker}</span>
                              <span className="u-note">
                                {group.runs.length} run{group.runs.length === 1 ? '' : 's'}
                                {group.runs.length > 1 && (() => {
                                  // Only worth saying when it actually moved.
                                  const verdicts = new Set(group.runs.map((r) => r.verdict))
                                  return verdicts.size > 1
                                    ? ` · signal changed (${[...verdicts].join(' → ')})`
                                    : ` · ${[...verdicts][0]} throughout`
                                })()}
                              </span>
                            </span>
                          </th>
                        </tr>
                        {group.runs.map((item) => (
                          <HistoryRow
                            key={item.id}
                            item={item}
                            selected={selected.includes(item.id)}
                            onSelect={() => toggleSelect(item.id)}
                            onOpen={() => onOpen({ view: 'detail', id: item.id })}
                            onDeleted={() => setReloadKey((k) => k + 1)}
                          />
                        ))}
                      </Fragment>
                    ))
                  : page.items.map((item) => (
                      <HistoryRow
                        key={item.id}
                        item={item}
                        selected={selected.includes(item.id)}
                        onSelect={() => toggleSelect(item.id)}
                        onOpen={() => onOpen({ view: 'detail', id: item.id })}
                        onDeleted={() => setReloadKey((k) => k + 1)}
                      />
                    ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </>
  )
}

function HistoryRow({
  item, selected, onSelect, onOpen, onDeleted,
}: {
  item: HistoryItem
  selected: boolean
  onSelect: () => void
  onOpen: () => void
  onDeleted: () => void
}) {
  const [bookmarked, setBookmarked] = useState(false)
  const [confirming, setConfirming] = useState(false)
  return (
    <tr>
      <td>
        <input
          type="checkbox"
          className="pick"
          aria-label={`Select ${item.ticker} run from ${fmtDate(item.created_at)} for comparison`}
          checked={selected}
          onChange={onSelect}
        />
      </td>
      <td className="num" style={{ fontSize: 'var(--t-small)', color: 'var(--ink-muted)', whiteSpace: 'nowrap' }}>
        {fmtDate(item.created_at)} · {timeAgo(item.created_at)}
      </td>
      <td className="mono" style={{ fontWeight: 600 }}><span className="u-row" style={{ gap: 8, flexWrap: 'nowrap' }}><CompanyMark ticker={item.ticker} size={20} />{item.ticker}</span></td>
      <td style={{ fontSize: 'var(--t-body)', color: 'var(--ink-muted)' }}>{item.company_name ?? '—'}</td>
      <td>
        <SignalWord signal={item.verdict} />
      </td>
      <td className="num">
        {item.confidence !== null ? item.confidence : '—'}
      </td>
      <td className="num">
        {item.composite_score !== null
          ? `${fmtSigned(item.composite_score, 3)}`
          : '—'}
      </td>
      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
        <button type="button" className="sys-btn sys-btn--ghost sys-btn--xs" onClick={onOpen}>
          Open
        </button>
        <button
          type="button"
          className={`sys-btn sys-btn--ghost sys-btn--xs confirmed${confirming ? ' is-confirming' : ''}`}
          title={bookmarked ? 'Saved' : 'Save to reports'}
          aria-label={bookmarked ? `${item.ticker} run saved` : `Save ${item.ticker} run to reports`}
          onClick={() => {
            void saveReport(item.id).then((saved) => {
              if (!saved) return
              setBookmarked(true)
              // The row stays on screen after saving, so unlike a delete
              // there is nothing to signal that anything happened. One ring,
              // once, on success only — never on the failed path.
              setConfirming(true)
              window.setTimeout(() => setConfirming(false), 500)
            })
          }}
        >
          {bookmarked ? 'Saved' : 'Save'}
        </button>
        <ConfirmButton
          className="sys-btn sys-btn--ghost sys-btn--xs"
          description={`Delete ${item.ticker} run from ${fmtDate(item.created_at)}`}
          confirmLabel="Delete?"
          onConfirm={() => deleteHistory(item.id)}
          onDone={onDeleted}
        >
          Delete
        </ConfirmButton>
      </td>
    </tr>
  )
}

/* ── saved reports ─────────────────────────────────────────────────────────── */

function SavedBrowser({ onOpen }: { onOpen: (mode: Mode) => void }) {
  const [saved, setSaved] = useState<SavedReport[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const [editing, setEditing] = useState<{ id: string; title: string; notes: string } | null>(null)

  useEffect(() => {
    let alive = true
    queueMicrotask(() => {
      if (alive) setFailed(false)
    })
    fetchSavedReports()
      .then((rows) => {
        if (alive) setSaved(rows)
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
    return () => {
      alive = false
    }
  }, [reloadKey])

  if (failed) {
    return (
      <Panel title="Saved reports" state="unavailable">
        <StateBlock
          state="unavailable"
          title="Saved reports could not be loaded"
          detail="Your bookmarks are safe on the server. Try again in a moment."
        >
          <div>
            <button type="button" className="sys-btn" onClick={() => setReloadKey((k) => k + 1)}>
              Try again
            </button>
          </div>
        </StateBlock>
      </Panel>
    )
  }
  if (saved === null) {
    return (
      <Panel title="Saved reports">
        <TableSkeleton rows={3} columns={4} />
      </Panel>
    )
  }
  if (saved.length === 0) {
    return (
      <Panel title="Saved reports">
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 'var(--d-2)' }}>
          <p className="sys-empty">
            No saved reports yet. Press Save on any row under All analyses to keep a run here, with
            room for your own notes.
          </p>
          <button type="button" className="sys-btn" onClick={() => onOpen({ view: 'history' })}>
            Browse all analyses
          </button>
        </div>
      </Panel>
    )
  }

  return (
    <Panel title="Saved reports" subtitle={`${saved.length} kept`}>
      <ul className="vault-saved">
        {saved.map((report) => {
          const isEditing = editing?.id === report.id
          return (
            <li key={report.id} className="vault-saved__item">
              <div className="vault-saved__head">
                {report.analysis && (
                  <>
                    <span className="mono" style={{ fontWeight: 600 }}>{report.analysis.ticker}</span>
                    <SignalWord signal={report.analysis.verdict} />
                  </>
                )}
                <span style={{ fontWeight: 600 }}>
                  {report.custom_title ?? report.analysis?.company_name ?? 'Saved analysis'}
                </span>
                <span className="sys-meta num" style={{ marginLeft: 'auto' }}>
                  Saved {timeAgo(report.saved_at)}
                </span>
              </div>

              {isEditing ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--d-2)' }}>
                  <label htmlFor={`title-${report.id}`} className="visually-hidden">Custom title</label>
                  <input
                    id={`title-${report.id}`}
                    className="sys-input sys-input--block"
                    style={{ maxWidth: 420 }}
                    placeholder="Custom title…"
                    value={editing.title}
                    onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  />
                  <label htmlFor={`notes-${report.id}`} className="visually-hidden">Notes</label>
                  <textarea
                    id={`notes-${report.id}`}
                    className="sys-input sys-input--block"
                    style={{ height: 88, padding: '6px 8px', resize: 'vertical' }}
                    placeholder="Your notes on this analysis…"
                    value={editing.notes}
                    onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                  />
                  <span style={{ display: 'flex', gap: 'var(--d-1)' }}>
                    <button
                      type="button"
                      className="sys-btn sys-btn--primary"
                      onClick={() => {
                        void updateSavedReport(report.id, {
                          custom_title: editing.title,
                          notes: editing.notes,
                        }).then((updated) => {
                          if (updated) {
                            setSaved((rows) => rows?.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)) ?? null)
                          }
                          setEditing(null)
                        })
                      }}
                    >
                      Save notes
                    </button>
                    <button type="button" className="sys-btn sys-btn--ghost" onClick={() => setEditing(null)}>
                      Cancel
                    </button>
                  </span>
                </div>
              ) : (
                report.notes && (
                  <p className="sys-empty" style={{ whiteSpace: 'pre-wrap' }}>
                    {report.notes}
                  </p>
                )
              )}

              {!isEditing && (
                <div style={{ display: 'flex', gap: 'var(--d-1)' }}>
                  <button
                    type="button"
                    className="sys-btn sys-btn--xs"
                    onClick={() => onOpen({ view: 'detail', id: report.analysis_history_id })}
                  >
                    Open report
                  </button>
                  <button
                    type="button"
                    className="sys-btn sys-btn--ghost sys-btn--xs"
                    onClick={() =>
                      setEditing({ id: report.id, title: report.custom_title ?? '', notes: report.notes ?? '' })
                    }
                  >
                    Edit notes
                  </button>
                  <ConfirmButton
                    className="sys-btn sys-btn--ghost sys-btn--xs"
                    description={`Remove saved report ${report.custom_title ?? report.analysis?.ticker ?? ''}`.trim()}
                    confirmLabel="Remove?"
                    onConfirm={() => deleteSavedReport(report.id)}
                    onDone={() => setSaved((rows) => rows?.filter((r) => r.id !== report.id) ?? null)}
                  >
                    Remove
                  </ConfirmButton>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

/* ── reopen a stored analysis ──────────────────────────────────────────────── */

function DetailView({ id, onBack }: { id: string; onBack: () => void }) {
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const [meta, setMeta] = useState<HistoryItem | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    fetchHistoryDetail(id)
      .then((row) => {
        if (!alive) return
        setMeta(row)
        setAnalysis(normalizeAnalysis(row.quant_payload as RawResearchResponse))
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
    return () => {
      alive = false
    }
  }, [id])

  return (
    <>
      <Toolbar>
        <button type="button" className="sys-btn sys-btn--ghost" onClick={onBack}>
          ← Back to Research log
        </button>
        {meta && (
          <span className="sys-meta num">
            As generated {fmtDate(meta.created_at)} · {timeAgo(meta.created_at)}
          </span>
        )}
      </Toolbar>

      {failed && (
        <Panel title="Analysis" state="unavailable">
          <StateBlock
            state="unavailable"
            title="This analysis could not be opened"
            detail="It may have been deleted, or the server did not answer. Try again in a moment."
          >
            <div>
              <button type="button" className="sys-btn" onClick={onBack}>
                Back to Research log
              </button>
            </div>
          </StateBlock>
        </Panel>
      )}
      {!failed && analysis === null && (
        <Panel title="Analysis" state="waking">
          <StateBlock state="waking" title="Opening the saved report" />
        </Panel>
      )}
      {analysis !== null && (
        <>
          <CompanyBand analysis={{ ...analysis, historyId: null }} />
          <AiPanel analysis={analysis} />
          <QuantPanel analysis={analysis} />
        </>
      )}
    </>
  )
}

/* ── deterministic comparison ──────────────────────────────────────────────── */

function DeltaBar({ delta, max }: { delta: number; max: number }) {
  const half = 50
  const width = Math.min(half, (Math.abs(delta) / Math.max(max, 0.001)) * half)
  return (
    <div style={{ position: 'relative', height: 6, background: 'var(--p-raised)', borderRadius: 'var(--r-sm)', flex: 1, minWidth: 120 }}>
      <span style={{ position: 'absolute', left: '50%', top: -2, bottom: -2, width: 1, background: 'var(--rule-strong)' }} />
      <span
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: delta >= 0 ? '50%' : `${half - width}%`,
          width: `${width}%`,
          background: delta >= 0 ? 'var(--e-pos)' : 'var(--e-neg)',
          borderRadius: 'var(--r-sm)',
        }}
      />
    </div>
  )
}

function CompareView({ a, b, onBack }: { a: string; b: string; onBack: () => void }) {
  const [result, setResult] = useState<CompareResult | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    fetchComparison(a, b)
      .then((r) => {
        if (alive) setResult(r)
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
    return () => {
      alive = false
    }
  }, [a, b])

  const maxFamilyDelta = result
    ? Math.max(0.001, ...result.families.map((f) => Math.abs(f.delta)))
    : 1

  return (
    <>
      <Toolbar>
        <button type="button" className="sys-btn sys-btn--ghost" onClick={onBack}>
          ← Back to Research log
        </button>
        <span className="sys-meta sys-meta--strong">Run comparison</span>
        {result !== null && !result.same_ticker && <Badge tone="warn">Two different companies</Badge>}
      </Toolbar>

      {failed && (
        <Panel title="Run comparison" state="unavailable">
          <StateBlock
            state="unavailable"
            title="These runs could not be compared"
            detail="One of them may have been deleted, or the server did not answer. Try again in a moment."
          >
            <div>
              <button type="button" className="sys-btn" onClick={onBack}>
                Back to Research log
              </button>
            </div>
          </StateBlock>
        </Panel>
      )}
      {!failed && result === null && (
        <Panel title="Run comparison" state="waking">
          <StateBlock state="waking" title="Comparing the two runs" />
        </Panel>
      )}

      {result !== null && (
        <>
          <Panel title="Signal change">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--d-3) var(--d-6)' }}>
              {[result.before, result.after].map((run, index) => (
                <div key={run.id}>
                  <p className="sys-label" style={{ margin: '0 0 var(--d-1)' }}>
                    {index === 0 ? 'Before' : 'After'} · {fmtDate(run.created_at)}
                  </p>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--d-2)', flexWrap: 'wrap' }}>
                    <span className="mono" style={{ fontWeight: 600 }}>{run.ticker}</span>
                    <SignalWord signal={run.verdict} />
                    <span className="sys-meta num">
                      confidence {run.confidence !== null ? run.confidence : '—'}
                      {run.composite_score !== null ? ` · score ${fmtSigned(run.composite_score, 3)}` : ''}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <p className="sys-empty hairline-top" style={{ marginTop: 'var(--d-3)', paddingTop: 'var(--d-3)' }}>
              {result.before.verdict === result.after.verdict
                ? `The signal held at ${result.after.verdict}`
                : `The signal moved from ${result.before.verdict} to ${result.after.verdict}`}
              {result.before.confidence !== null && result.after.confidence !== null && (
                <> · confidence {result.before.confidence} → {result.after.confidence} of 100</>
              )}
              {result.risk.level_before && result.risk.level_after && (
                <> · risk {result.risk.level_before.toLowerCase()} → {result.risk.level_after.toLowerCase()}</>
              )}
            </p>
          </Panel>

          <Panel
            title="What moved"
            subtitle="How much each family's part of the score changed, from both saved scorecards"
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--d-2)' }}>
              {result.families.map((family) => (
                <div key={family.family} style={{ display: 'flex', alignItems: 'center', gap: 'var(--d-3)', flexWrap: 'wrap' }}>
                  <span style={{ width: 96, flexShrink: 0, fontSize: 'var(--t-small)', fontWeight: family.changed ? 600 : 400, color: family.changed ? 'var(--ink)' : 'var(--ink-muted)' }}>
                    {family.label}
                  </span>
                  <span className="num" style={{ width: 130, flexShrink: 0, fontSize: 'var(--t-small)', color: 'var(--ink-muted)' }}>
                    {family.before !== null ? family.before.toFixed(3) : '—'} → {family.after !== null ? family.after.toFixed(3) : '—'}
                  </span>
                  <DeltaBar delta={family.delta} max={maxFamilyDelta} />
                  <span className="num" style={{ width: 64, textAlign: 'right', flexShrink: 0, fontSize: 'var(--t-small)', fontWeight: 600, color: !family.changed ? 'var(--ink-faint)' : family.delta >= 0 ? 'var(--e-pos)' : 'var(--e-neg)' }}>
                    {fmtSigned(family.delta, 3)}
                  </span>
                </div>
              ))}
              {/* Macro + risk rows use the same layout */}
              <div className="hairline-top" style={{ display: 'flex', alignItems: 'center', gap: 'var(--d-3)', flexWrap: 'wrap', paddingTop: 'var(--d-2)' }}>
                <span style={{ width: 96, flexShrink: 0, fontSize: 'var(--t-small)', color: 'var(--ink-muted)' }}>Macro (SRM)</span>
                <span className="num u-note">
                  {result.macro.srm_before ?? '—'} → {result.macro.srm_after ?? '—'}
                  {result.macro.srm_delta !== null && (
                    <span style={{ color: result.macro.srm_delta > 0 ? 'var(--e-warn)' : 'var(--ink-muted)' }}>
                      {' '}({fmtSigned(result.macro.srm_delta, 2)})
                    </span>
                  )}
                </span>
                <span style={{ width: 96, flexShrink: 0, fontSize: 'var(--t-small)', color: 'var(--ink-muted)', marginLeft: 'var(--d-4)' }}>Risk score</span>
                <span className="num u-note">
                  {result.risk.score_before ?? '—'} → {result.risk.score_after ?? '—'}
                </span>
              </div>
            </div>
          </Panel>

          <Panel title="Factor detail" flush>
            <div className="sys-scroll-x">
              <table className="sys-table" style={{ minWidth: 520 }}>
                <thead>
                  <tr>
                    <th scope="col">Factor</th>
                    <th scope="col">Family</th>
                    <th scope="col" className="num">Before</th>
                    <th scope="col" className="num">After</th>
                    <th scope="col" className="num">Change</th>
                  </tr>
                </thead>
                <tbody>
                  {result.factors.map((factor) => (
                    <tr key={factor.name} style={{ opacity: factor.changed ? 1 : 0.55 }}>
                      <td style={{ fontWeight: factor.changed ? 600 : 400 }}>{factor.name}</td>
                      <td className="u-note">{factor.family ?? '—'}</td>
                      <td className="num">
                        {factor.before !== null ? factor.before.toFixed(3) : '—'}
                      </td>
                      <td className="num">
                        {factor.after !== null ? factor.after.toFixed(3) : '—'}
                      </td>
                      <td className="num" style={{ fontWeight: 600, color: !factor.changed ? 'var(--ink-faint)' : factor.delta >= 0 ? 'var(--e-pos)' : 'var(--e-neg)' }}>
                        {fmtSigned(factor.delta, 3)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}
    </>
  )
}

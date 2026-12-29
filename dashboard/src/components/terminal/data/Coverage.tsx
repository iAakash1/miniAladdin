/**
 * Dataset coverage.
 *
 * Which source spans which period, drawn on one shared axis. A catalogue lists
 * datasets; this shows where they overlap — and the overlap is what actually
 * bounds an experiment, because a panel can only start once every source it
 * needs has begun.
 *
 * The usable window is computed as the intersection and marked, since that is
 * the constraint no individual row reveals.
 */
'use client'

import { useEffect, useMemo, useState } from 'react'
import { readerError } from '@/lib/failure'
import { readResource } from '@/lib/resource'
import { plainWords } from '@/components/system/state-meaning'

import { Panel, Prose, StateBlock, Status, Value, type ResearchState } from '@/components/system'
import { TableSkeleton } from '@/components/system/composition'

interface Source {
  dataset_id: string
  role?: string
  rows?: number
  min_date?: string
  max_date?: string
  point_in_time_status?: string
  survivorship_status?: string
  retrieved_at?: string
  partitions?: number
}

function pitState(status?: string): ResearchState {
  const v = (status ?? '').toLowerCase()
  if (v.includes('point_in_time')) return 'recorded'
  if (v.includes('unknown') || !v) return 'unknown'
  return 'stale'
}

const DAY = 86_400_000

interface Run { experiment_id?: string; dataset_sources?: Source[] }
interface Listed { experiment_id: string; void?: boolean; status?: string; generated_at?: string | null }

/**
 * The dataset sources of the newest run that recorded them. The newest run is
 * not always one: a search over a frozen panel (EXP-007) names the panel's
 * experiment rather than its sources, so the registry is walked back, newest
 * first, to the run that did.
 */
export async function newestSources(
  read: <T>(url: string) => Promise<T>,
): Promise<{ sources: Source[]; experiment: string | null }> {
  const latest = await read<Run>('/api/quant/latest')
  if (latest.dataset_sources?.length) return { sources: latest.dataset_sources, experiment: latest.experiment_id ?? null }
  const listing = await read<{ experiments?: Listed[] }>('/api/quant/experiments')
  const earlier = (listing.experiments ?? [])
    .filter((e) => !e.void && e.status === 'complete' && e.generated_at && e.experiment_id !== latest.experiment_id)
    .sort((a, b) => String(b.generated_at).localeCompare(String(a.generated_at)))
    .slice(0, 4)
  for (const e of earlier) {
    const run = await read<Run>(`/api/quant/experiments/${encodeURIComponent(e.experiment_id)}`)
    if (run.dataset_sources?.length) return { sources: run.dataset_sources, experiment: e.experiment_id }
  }
  return { sources: [], experiment: null }
}

export default function Coverage() {
  const [sources, setSources] = useState<Source[] | null>(null)
  const [from, setFrom] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    newestSources((url) => readResource(url, 'artifact'))
      .then((r) => { if (alive) { setSources(r.sources); setFrom(r.experiment) } })
      .catch((e: Error) => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [])

  const dated = useMemo(
    // A date that cannot be read cannot bound a window: it would turn every
    // limit below into NaN and the panel into an exception.
    () => (sources ?? []).filter((s) => s.min_date && s.max_date
      && Number.isFinite(Date.parse(s.min_date)) && Number.isFinite(Date.parse(s.max_date))),
    [sources],
  )

  const bounds = useMemo(() => {
    if (!dated.length) return null
    const starts = dated.map((s) => Date.parse(s.min_date!))
    const ends = dated.map((s) => Date.parse(s.max_date!))
    return {
      first: Math.min(...starts),
      last: Math.max(...ends),
      // The panel can only begin once every source has, and must end when the
      // first one stops. That intersection is the real usable window.
      usableFrom: Math.max(...starts),
      usableTo: Math.min(...ends),
    }
  }, [dated])

  if (error) {
    return <Panel title="Coverage" state="unavailable"><StateBlock state="unavailable" title="Sources could not be read" detail={`${readerError(error)}.`} /></Panel>
  }
  if (!sources) {
    return <Panel title="Usable window" state="waking" flush><TableSkeleton rows={9} columns={5} /></Panel>
  }
  if (!dated.length) {
    return <Panel title="Coverage" state="unavailable"><StateBlock state="unavailable" title="No run records a dated source" detail="Nothing is drawn where a range was not recorded." /></Panel>
  }

  const span = Math.max(1, bounds!.last - bounds!.first)
  const pos = (t: number) => ((t - bounds!.first) / span) * 100
  const usableDays = Math.max(0, Math.round((bounds!.usableTo - bounds!.usableFrom) / DAY))
  const totalDays = Math.round(span / DAY)
  const undated = (sources.length - dated.length)

  return (
    <>
      <Panel
        title="Usable window"
        subtitle={`The dates every source covers at once${from ? ` · sources as ${from} recorded them` : ''}`}
        state={usableDays > 0 ? 'recorded' : 'blocked'}
      >
        {/* The page's one Strip, at the top, belongs to the catalog; the
            window's own figures are stated here in a sentence, and the counts
            sit in the subtitles of the two panels below. */}
        <Prose>
          The sources together span {totalDays.toLocaleString('en-US')} days, but only{' '}
          <strong style={{ color: 'var(--ink)' }}>{usableDays.toLocaleString('en-US')} days</strong> are covered by all of
          them at once — <span className="sys-num">{new Date(bounds!.usableFrom).toISOString().slice(0, 10)}</span> to{' '}
          <span className="sys-num">{new Date(bounds!.usableTo).toISOString().slice(0, 10)}</span>. That intersection, not the
          union, bounds any experiment needing every source, and it is the figure no
          individual row shows.
        </Prose>
      </Panel>

      <Panel title="Coverage" subtitle={`${dated.length} dated sources`} flush>
        <div style={{ padding: 'var(--d-3) var(--d-4)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 'var(--d-2)' }}>
            <span className="sys-meta">{new Date(bounds!.first).toISOString().slice(0, 10)}</span>
            <span className="sys-meta">{new Date(bounds!.last).toISOString().slice(0, 10)}</span>
          </div>

          {dated.map((s) => {
            const from = Date.parse(s.min_date!)
            const to = Date.parse(s.max_date!)
            return (
              <div
                key={`${s.dataset_id}-${s.role ?? ''}`}
                style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 296px) 1fr 96px', gap: 'var(--d-3)', alignItems: 'center', height: 'var(--row-compact)' }}
              >
                <span
                  className="sys-meta sys-mono"
                  style={{ color: 'var(--ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  title={`${s.dataset_id}${s.role ? ` · ${s.role}` : ''}`}
                >
                  {s.dataset_id}
                </span>
                <div style={{ position: 'relative', height: 9, background: 'var(--p-sunken)', border: '1px solid var(--rule)' }}>
                  {/* The usable intersection, so each bar is read against it. */}
                  <span
                    style={{
                      position: 'absolute', top: 0, bottom: 0,
                      left: `${pos(bounds!.usableFrom)}%`,
                      width: `${Math.max(0, pos(bounds!.usableTo) - pos(bounds!.usableFrom))}%`,
                      background: 'var(--ink-faint)', opacity: 0.14,
                    }}
                  />
                  <span
                    title={`${s.min_date} → ${s.max_date}, ${s.rows?.toLocaleString('en-US') ?? '—'} rows`}
                    style={{
                      position: 'absolute', top: 0, bottom: 0,
                      left: `${pos(from)}%`,
                      width: `${Math.max(0.6, pos(to) - pos(from))}%`,
                      background: pitState(s.point_in_time_status) === 'recorded' ? 'var(--s-recorded)' : 'var(--s-stale)',
                      opacity: 0.7,
                    }}
                  />
                </div>
                <span className="sys-num" style={{ fontSize: 'var(--t-micro)' }}>
                  {s.rows ? s.rows.toLocaleString('en-US') : '—'}
                </span>
              </div>
            )
          })}

          <div style={{ display: 'flex', gap: 'var(--d-4)', marginTop: 'var(--d-3)', flexWrap: 'wrap' }}>
            <span className="sys-meta"><span style={{ display: 'inline-block', width: 10, height: 6, background: 'var(--s-recorded)', opacity: 0.7, marginRight: 4 }} />point in time</span>
            <span className="sys-meta"><span style={{ display: 'inline-block', width: 10, height: 6, background: 'var(--s-stale)', opacity: 0.7, marginRight: 4 }} />not point in time</span>
            <span className="sys-meta"><span style={{ display: 'inline-block', width: 10, height: 6, background: 'var(--ink-faint)', opacity: 0.2, marginRight: 4 }} />usable intersection</span>
          </div>
        </div>
      </Panel>

      <Panel title="Sources" subtitle={`${sources.length} sources${undated ? ` · ${undated} without a recorded range` : ''}`} flush>
        <div className="sys-scroll-x">
          <table className="sys-table">
            <thead>
              <tr>
                <th scope="col">Dataset</th><th scope="col">Role</th><th scope="col" className="num">Rows</th><th scope="col" className="num">Partitions</th>
                <th scope="col">From</th><th scope="col">To</th><th scope="col">Point in time</th><th scope="col">Survivorship</th><th scope="col">Retrieved</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => (
                <tr key={`${s.dataset_id}-${s.role ?? ''}`}>
                  <td style={{ fontFamily: 'var(--font-mono)' }}>{s.dataset_id}</td>
                  <td>{s.role ? plainWords(s.role) : '—'}</td>
                  <td className="num"><Value value={s.rows ?? null} kind="count" /></td>
                  <td className="num"><Value value={s.partitions ?? null} kind="count" /></td>
                  <td className="num">{s.min_date ?? <span className="sys-null">—</span>}</td>
                  <td className="num">{s.max_date ?? <span className="sys-null">—</span>}</td>
                  <td><Status state={pitState(s.point_in_time_status)} label={s.point_in_time_status ?? 'unknown'} /></td>
                  <td><span className="sys-meta sys-meta--strong">{s.survivorship_status ? plainWords(s.survivorship_status) : '—'}</span></td>
                  <td><span className="sys-meta sys-meta--strong">{s.retrieved_at?.slice(0, 10) ?? '—'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  )
}

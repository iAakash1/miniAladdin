/**
 * Research timeline.
 *
 * Built only from timestamps that were actually recorded — registry
 * registrations and status changes, and locally written memos. Nothing is
 * inferred and no event is synthesised to fill a quiet stretch, so a sparse
 * timeline is a true statement that little was recorded rather than a gap the
 * display papered over.
 *
 * Events are grouped by day and ordered newest first, because the question a
 * timeline answers is what happened recently, not what happened first.
 */
'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'

import { Panel, Prose, StateBlock, Status, Strip, type ResearchState } from '@/components/system'
import { Segmented, StripSkeleton, TableSkeleton, Toolbar, ToolbarGroup, ToolbarSpacer } from '@/components/system/composition'
import { readerError } from '@/lib/failure'
import { useMemos } from '@/lib/research/memos'
import { KINDS, href as objectHref, type ObjectKind } from '@/lib/research/objects'
import { readResource } from '@/lib/resource'
import { plainHead } from '@/lib/researchLabels'

interface Entry {
  key: string
  model_id: string
  label: string
  status: string
  created_at?: string
  updated_at?: string
  /**
   * A recorded transition, in the registry's own shape: where the model moved
   * from, where it moved to, when, and why.
   *
   * This was declared as `{ status, note }`, which no row carries. Every
   * transition rendered as "status → undefined" with no reason and the wrong
   * state colour — well-formed markup describing nothing, on the one workspace
   * whose entire job is to say what happened.
   */
  status_history?: { at?: string; from?: string; to?: string; reason?: string }[]
}

interface Event {
  at: string
  kind: ObjectKind
  id: string
  label: string
  what: string
  detail?: string
  state: ResearchState
}

function statusState(status: string): ResearchState {
  switch (status) {
    case 'production': return 'production'
    case 'production_candidate':
    case 'validated': return 'candidate'
    case 'retired': return 'retired'
    default: return 'experimental'
  }
}

export default function ResearchTimeline() {
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  // One kind of event at a time, or all of them ('').
  const [kind, setKind] = useState<ObjectKind | ''>('')
  const localMemos = useMemos()

  useEffect(() => {
    let alive = true
    readResource<{ entries?: Entry[] }>('/api/ml/registry', 'artifact')
      .then((d) => { if (alive) setEntries(d.entries ?? []) })
      .catch((e: Error) => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [])

  const events = useMemo(() => {
    const out: Event[] = []

    for (const e of entries ?? []) {
      if (e.created_at) {
        out.push({
          at: e.created_at, kind: 'model', id: e.model_id, label: e.model_id,
          what: 'registered', detail: e.label, state: statusState(e.status),
        })
      }
      // A status change is only an event when it actually differs from the
      // registration; otherwise the two timestamps describe one act.
      if (e.updated_at && e.created_at && e.updated_at !== e.created_at) {
        out.push({
          at: e.updated_at, kind: 'model', id: e.model_id, label: e.model_id,
          what: `updated · ${e.status}`, detail: e.label, state: statusState(e.status),
        })
      }
      for (const h of e.status_history ?? []) {
        if (!h.at || !h.to) continue
        out.push({
          at: h.at, kind: 'model', id: e.model_id, label: e.model_id,
          // Both ends of the transition. "retired" alone does not say what it
          // was retired from, and a move out of production is a different
          // event from a move out of experimental.
          what: h.from ? `${h.from} → ${h.to}` : `→ ${h.to}`,
          detail: h.reason,
          state: statusState(h.to),
        })
      }
    }

    for (const m of localMemos) {
      out.push({
        at: new Date(m.createdAt).toISOString(), kind: 'memo', id: m.id,
        label: m.title || 'Untitled memo', what: 'memo written',
        detail: `${m.references.length} references`, state: 'recorded',
      })
    }

    return out.sort((a, b) => b.at.localeCompare(a.at))
  }, [entries, localMemos])

  const filtered = useMemo(
    () => (kind === '' ? events : events.filter((e) => e.kind === kind)),
    [events, kind],
  )

  const byDay = useMemo(() => {
    const map = new Map<string, Event[]>()
    for (const e of filtered) {
      const day = e.at.slice(0, 10)
      const list = map.get(day) ?? []
      list.push(e)
      map.set(day, list)
    }
    return [...map.entries()]
  }, [filtered])

  const present = useMemo(() => [...new Set(events.map((e) => e.kind))], [events])

  if (error) return <StateBlock state="unavailable" title="The registry could not be read" detail={`${readerError(error)}.`} />
  if (!entries) {
    return (
      <>
        <StripSkeleton />
        <Panel title="Events" state="waking" flush><TableSkeleton rows={10} columns={4} /></Panel>
      </>
    )
  }

  return (
    <>
      <Strip metrics={[
        { label: 'Events', value: events.length, kind: 'count' },
        { label: 'Days', value: byDay.length, kind: 'count' },
        { label: 'Models registered', value: events.filter((e) => e.what === 'registered').length, kind: 'count' },
        { label: 'Memos', value: localMemos.length, kind: 'count' },
        { label: 'First', value: events.length ? events[events.length - 1].at.slice(0, 10) : null },
        { label: 'Last', value: events.length ? events[0].at.slice(0, 10) : null },
      ]} />

      <Toolbar>
        <ToolbarGroup label="Related pages">
          <Link href="/terminal/evidence" className="sys-btn">Registry</Link>
          <Link href="/terminal/experiments" className="sys-btn">Experiments</Link>
          <Link href="/terminal/memos" className="sys-btn">Memos</Link>
        </ToolbarGroup>
        <ToolbarSpacer />
        <span className="sys-meta">Recorded timestamps only</span>
      </Toolbar>

      <Panel
        title="Events"
        subtitle={`${filtered.length} of ${events.length} events`}
        flush
        actions={present.length > 1 ? (
          <Segmented<ObjectKind | ''>
            label="Show events of one kind"
            value={kind}
            onChange={setKind}
            options={[
              { value: '', label: 'All' },
              ...present.map((k) => ({ value: k, label: KINDS[k].plural })),
            ]}
          />
        ) : undefined}
      >
        {byDay.length === 0 ? (
          <p className="sys-empty" style={{ padding: 'var(--d-3)' }}>
            No events. Nothing recorded a timestamp for the selected kinds, and no event is synthesised to fill the gap.
          </p>
        ) : (
          <div style={{ padding: 'var(--d-3)' }}>
            {byDay.map(([day, list]) => (
              <section key={day} style={{ marginBottom: 'var(--d-4)' }}>
                <div className="sys-label" style={{ marginBottom: 'var(--d-2)', position: 'sticky', top: 0, background: 'var(--p-panel)', paddingBottom: 2 }}>
                  {day} <span className="sys-meta" style={{ marginLeft: 6 }}>{list.length} events</span>
                </div>
                <ol className="lin">
                  {list.map((e, i) => (
                    <li className="lin-row" key={`${e.at}-${e.id}-${i}`}>
                      <div className="lin-spine" aria-hidden>
                        <span className="lin-dot" />
                        {i < list.length - 1 ? <span className="lin-line" /> : null}
                      </div>
                      <div className="lin-body" style={{ paddingBottom: 'var(--d-3)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--d-2)', flexWrap: 'wrap' }}>
                          <span className="sys-meta">{e.at.slice(11, 19)}</span>
                          <span className="pal-glyph" aria-hidden>{KINDS[e.kind].glyph}</span>
                          <Link
                            href={objectHref({ kind: e.kind, id: e.id, label: e.label })}
                            style={{ color: 'inherit', fontFamily: 'var(--font-mono)', fontSize: 'var(--t-body)' }}
                          >
                            {e.label}
                          </Link>
                          <span className="sys-meta sys-meta--strong">{e.what}</span>
                          <Status state={e.state} />
                        </div>
                        {e.detail ? <p className="lin-detail">{plainHead(e.detail)}</p> : null}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>
        )}
      </Panel>

      <Panel title="What is and is not here">
        <Prose>
          Only timestamps that were actually recorded: model registrations, status
          changes where the registry captured one, and memos written in this
          browser. Experiment runs, data ingestions and backtests do not all carry
          an event timestamp in the artifacts, so they are absent rather than
          reconstructed from file modification times — an inferred timestamp on a
          research record is a fact the record does not contain.
        </Prose>
      </Panel>
    </>
  )
}

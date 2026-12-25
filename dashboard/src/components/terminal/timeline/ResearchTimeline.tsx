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
 * timeline answers is what happened recently, not what happened first. One act
 * often writes many records at once (a training run registers every model it
 * fitted; an audit retires a whole study), so records written in the same
 * minute, for the same reason, are one entry: named once, with the reason once
 * and the records listed under it.
 */
'use client'

import { Fragment, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'

import { Panel, Prose, StateBlock, Status, Strip, type ResearchState } from '@/components/system'
import { Segmented, StripSkeleton, TableSkeleton, Toolbar, ToolbarGroup, ToolbarSpacer } from '@/components/system/composition'
import { readerError } from '@/lib/failure'
import { useMemos } from '@/lib/research/memos'
import { KINDS, href as objectHref, type ObjectKind } from '@/lib/research/objects'
import { readResource } from '@/lib/resource'
import { plainHead } from '@/lib/researchLabels'

export interface Entry {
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

export interface Event {
  at: string
  kind: ObjectKind
  id: string
  label: string
  what: string
  /** The model's prediction target, such as fwd_rank_21. */
  target?: string
  /** A recorded transition's two ends, drawn as the two states. */
  move?: { from?: string; to: string }
  detail?: string
  state: ResearchState
}

/** Records written by one act: the same kind, what and reason, in the same minute. */
export interface Batch { key: string; at: string; kind: ObjectKind; what: string; move?: Event['move']; detail?: string; events: Event[] }

/** The records of a batch, a few by name and the rest a click away, after the
    target they were fitted for when a batch spans more than one. */
function Records({ events, target }: { events: Event[]; target?: string }) {
  const [all, setAll] = useState(false)
  const shown = all ? events : events.slice(0, 6)
  return (
    <p className="tl-records">
      {target ? <span className="tl-target">{target}</span> : null}
      {shown.map((e, i) => (
        <Fragment key={`${e.id}-${i}`}>
          {i ? ', ' : null}
          <Link href={objectHref({ kind: e.kind, id: e.id, label: e.label })} className="tl-name">{e.label}</Link>
        </Fragment>
      ))}
      {/* The button stays where it was, so the focus it holds is not lost. */}
      {events.length > 6 ? (
        <>
          {' '}
          <button type="button" className="tl-more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
            {all ? 'show fewer' : `and ${events.length - 6} more`}
          </button>
        </>
      ) : null}
    </p>
  )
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

/**
 * The registry's recorded acts, one event each. An update is its own event
 * only when it is neither the registration written microseconds later nor a
 * recorded transition, which carries both of its ends.
 */
export function registryEvents(entries: Entry[]): Event[] {
  const out: Event[] = []
  for (const e of entries) {
    if (e.created_at) {
      out.push({
        at: e.created_at, kind: 'model', id: e.model_id, label: e.model_id,
        what: 'registered', target: e.label, state: statusState(e.status),
      })
    }
    const history = (e.status_history ?? []).filter((h) => h.at && h.to)
    // An update is its own event only when it is not the registration
    // written a few microseconds later, and not a recorded transition,
    // which is listed below with both of its ends.
    const second = (at: string) => at.slice(0, 19)
    if (
      e.updated_at && e.created_at && second(e.updated_at) !== second(e.created_at)
      && !history.some((h) => second(h.at as string) === second(e.updated_at as string))
    ) {
      out.push({
        at: e.updated_at, kind: 'model', id: e.model_id, label: e.model_id,
        what: 'updated', target: e.label, state: statusState(e.status),
      })
    }
    for (const h of history) {
      out.push({
        at: h.at as string, kind: 'model', id: e.model_id, label: e.model_id,
        // Both ends of the transition. "retired" alone does not say what it
        // was retired from, and a move out of production is a different
        // event from a move out of experimental.
        what: h.from ? `${h.from} → ${h.to}` : `→ ${h.to}`,
        move: { from: h.from, to: h.to as string },
        target: e.label,
        detail: h.reason,
        state: statusState(h.to as string),
      })
    }
  }
  return out
}

/**
 * Events, newest first, as days of batches: records written in the same
 * minute, of one kind, by the same act and for the same reason are one batch,
 * which takes its latest time and keeps the events' order.
 */
export function batchDays(events: Event[]): [string, Batch[]][] {
  const batches = new Map<string, Batch>()
  for (const e of events) {
    const key = [e.at.slice(0, 16), e.kind, e.what, e.detail ?? ''].join('\u0000')
    const batch = batches.get(key)
    if (batch) batch.events.push(e)
    else batches.set(key, { key, at: e.at, kind: e.kind, what: e.what, move: e.move, detail: e.detail, events: [e] })
  }
  const days = new Map<string, Batch[]>()
  for (const b of batches.values()) {
    const day = b.at.slice(0, 10)
    days.set(day, [...(days.get(day) ?? []), b])
  }
  return [...days.entries()]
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
    const out: Event[] = registryEvents(entries ?? [])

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

  const byDay = useMemo(() => batchDays(filtered), [filtered])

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
                  {day} <span className="sys-meta" style={{ marginLeft: 6 }}>{list.reduce((sum, b) => sum + b.events.length, 0)} events</span>
                </div>
                <ol className="lin">
                  {list.map((b, i) => {
                    const one = b.events.length === 1 ? b.events[0] : null
                    const targets = [...new Set(b.events.map((e) => e.target ?? ''))]
                    return (
                      <li className="lin-row" key={b.key}>
                        <div className="lin-spine" aria-hidden>
                          <span className="lin-dot" />
                          {i < list.length - 1 ? <span className="lin-line" /> : null}
                        </div>
                        <div className="lin-body" style={{ paddingBottom: 'var(--d-3)' }}>
                          <div className="tl-head">
                            <span className="sys-meta sys-num">{b.at.slice(11, 19)}</span>
                            <span className="pal-glyph" aria-hidden>{KINDS[b.kind].glyph}</span>
                            {one ? (
                              <Link href={objectHref({ kind: one.kind, id: one.id, label: one.label })} className="tl-name">{one.label}</Link>
                            ) : (
                              <span className="tl-count">{b.events.length} {KINDS[b.kind].plural.toLowerCase()}</span>
                            )}
                            {b.move ? (
                              <span className="tl-move">
                                <span className="sys-meta sys-meta--strong">moved</span>
                                {b.move.from ? (
                                  <>
                                    <span className="sys-sr-only">from</span>
                                    <Status state={statusState(b.move.from)} label={b.move.from} />
                                    <span className="tl-arrow" aria-hidden>→</span>
                                  </>
                                ) : null}
                                <span className="sys-sr-only">to</span>
                                <Status state={statusState(b.move.to)} label={b.move.to} />
                              </span>
                            ) : (
                              <span className="sys-meta sys-meta--strong">{b.what}</span>
                            )}
                            {/* The state today, not at the time: shown for an update,
                                which set it, and never for a registration. */}
                            {one && b.what === 'updated' ? <Status state={one.state} /> : null}
                          </div>
                          {targets.length === 1 && targets[0] ? <p className="lin-detail">Target <span className="sys-mono">{targets[0]}</span></p> : null}
                          {b.detail ? <p className="lin-detail">{plainHead(b.detail)}</p> : null}
                          {one ? null : targets.length === 1 ? <Records events={b.events} /> : targets.map((t) => (
                            <Records key={t} target={t || 'No target'} events={b.events.filter((e) => (e.target ?? '') === t)} />
                          ))}
                        </div>
                      </li>
                    )
                  })}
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

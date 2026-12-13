/**
 * Experiment registry.
 *
 * Experiments were a developer artifact reachable through a validation page.
 * They are the product's evidence base and belong at the top level.
 *
 * A void experiment is shown, not filtered out. An experiment that was
 * invalidated is a fact about the research record, and a registry that quietly
 * omits its failures is not a registry.
 */
'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'

import { Panel, StateBlock, Status, Value } from '@/components/system'
import { DataTable, type DataColumn } from '@/components/system/DataTable'
import { readerError } from '@/lib/failure'
import { recordVisit } from '@/lib/research/history'
import { TableSkeleton } from '@/components/system/composition'
import ExperimentEvidence from './ExperimentEvidence'
import { readResource } from '@/lib/resource'
import { plainHead } from '@/lib/researchLabels'

/** Long text in a table cell stays on one line; the full text is its title. */
const CLIP = { display: 'block', maxWidth: '72ch', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const

interface Row {
  experiment_id: string
  void: boolean
  void_reason?: string | null
  status?: string
  /** Recorded verbatim from the selection artifact. Never restated here. */
  verdict?: string
  verdict_passed?: boolean
  holdout_touched?: boolean
  detail?: string | null
}

interface Detail {
  integrity?: Record<string, unknown> | null
  negative_controls?: { controls?: unknown[] } | null
  walk_forward_plan?: Record<string, unknown> | null
  cost_sensitivity?: Record<string, unknown[]> | null
  probability_of_backtest_overfitting?: Record<string, unknown> | null
  experiment_id?: string
  void?: boolean
  void_reason?: string | null
  definition?: Record<string, unknown>
  features_used?: string[]
  dataset_sources?: { dataset_id: string; role?: string; rows?: number; min_date?: string; max_date?: string; point_in_time_status?: string; survivorship_status?: string }[]
  leaderboard?: Record<string, unknown>[]
  fold_rows?: Record<string, unknown>[]
  generated_at?: string
  fingerprint?: string
}

export default function ExperimentRegistry() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  // The fetched detail is tagged with the id it was fetched for, so a stale
  // response is filtered at render rather than cleared inside the effect. The
  // clear-then-refetch shape drops a render with neither the old nor the new
  // value, which reads as "no data" for a frame.
  const [detail, setDetail] = useState<{ id: string; data: Detail } | null>(null)
  const [detailError, setDetailError] = useState<{ id: string; message: string } | null>(null)

  useEffect(() => {
    let alive = true
    readResource<{ experiments?: Row[] }>('/api/quant/experiments', 'artifact')
      .then((d) => { if (alive) setRows(d.experiments ?? []) })
      .catch((e: Error) => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!selected) return
    let alive = true
    const id = selected
    readResource<Detail>(`/api/quant/experiments/${id}`, 'artifact')
      .then((d) => { if (alive) setDetail({ id, data: d }) })
      .catch((e: Error) => { if (alive) setDetailError({ id, message: e.message }) })
    return () => { alive = false }
  }, [selected])

  const columns: DataColumn<Row>[] = useMemo(() => [
    { key: 'id', header: 'Experiment', width: '18%', sort: (r) => r.experiment_id, text: (r) => r.experiment_id, render: (r) => <span className="sys-mono">{r.experiment_id}</span> },
    { key: 'state', header: 'State', width: '14%', sort: (r) => (r.void ? 'void' : r.status ?? ''), text: (r) => (r.void ? 'void' : r.status ?? ''), render: (r) => <Status state={r.void ? 'unavailable' : 'recorded'} label={r.void ? 'void' : (r.status ?? 'recorded')} /> },
    /* The recorded gate verdict, beside the state rather than a click away.
       EXP-007 completed and did not produce a candidate, and those are two
       facts a reader of this table needs together. A row with no verdict has
       not been through selection — an em dash, never a pass. */
    {
      key: 'verdict',
      header: 'Verdict',
      width: '22%',
      sort: (r) => r.verdict ?? '',
      text: (r) => r.verdict ?? '',
      render: (r) => (r.verdict
        ? <Status state={r.verdict_passed ? 'recorded' : 'blocked'} label={r.verdict} />
        : <span className="sys-null" title="No selection has been run for this experiment">—</span>),
    },
    {
      key: 'holdout',
      header: 'Holdout',
      width: '12%',
      sort: (r) => String(r.holdout_touched),
      text: (r) => (r.holdout_touched === undefined ? '' : r.holdout_touched ? 'spent' : 'untouched'),
      render: (r) => (r.holdout_touched === undefined
        ? <span className="sys-null" title="Not recorded for this experiment">—</span>
        /* Untouched, not sealed. The holdout has not been spent; nothing
           has verified it is intact, and those are different claims. */
        : <span className="sys-meta sys-meta--strong">{r.holdout_touched ? 'Spent' : 'Untouched'}</span>),
    },
    {
      key: 'detail', header: 'Detail', text: (r) => `${r.detail ?? ''} ${r.void_reason ?? ''}`,
      // One line per experiment: a long note is clipped here and read in full on hover.
      render: (r) => <span className="sys-meta sys-meta--strong" style={CLIP} title={r.detail ?? r.void_reason ?? undefined}>{plainHead(r.detail ?? r.void_reason ?? '—')}</span>,
    },
  ], [])

  if (error) {
    return (
      <Panel title="Experiments" state="unavailable">
        <StateBlock state="unavailable" title="The registry could not be read" detail={`${readerError(error)}. No list is shown in its place.`} />
      </Panel>
    )
  }
  if (!rows) {
    return <Panel title="Registry" state="waking" flush><TableSkeleton rows={6} columns={3} /></Panel>
  }

  const live = rows.filter((r) => !r.void).length

  return (
    <>
      {/* Void experiments are counted and listed, never dropped: an
          invalidated run is a fact about the record. */}
      <Panel title="Registry" subtitle={`${rows.length} recorded · ${live} valid · ${rows.length - live} void`} flush>
        <DataTable
          columns={columns} rows={rows} rowKey={(r) => r.experiment_id}
          density="compact" filterPlaceholder="Filter experiments"
          selectedKey={selected ?? undefined}
          onSelect={(r) => {
            setSelected(r.experiment_id)
            recordVisit({ kind: 'experiment', id: r.experiment_id, label: r.experiment_id, detail: r.void ? 'void' : r.status })
          }}
        />
      </Panel>

      {!selected ? (
        <Panel title="Selected experiment">
          <p className="sys-empty">
            Choose a row in the registry to see its dataset sources, the features it
            used and its fold results.
          </p>
        </Panel>
      ) : detailError?.id === selected ? (
        <Panel title="Selected experiment" state="unavailable">
          <StateBlock state="unavailable" title={`${selected} could not be read`} detail={detailError.message} />
        </Panel>
      ) : detail?.id !== selected ? (
        <Panel title="Selected experiment" state="waking"><StateBlock state="waking" title={`Reading ${selected}`} /></Panel>
      ) : (
        <>
          <Panel
            title="Experiment"
            subtitle={detail.data.experiment_id ?? selected}
            state={detail.data.void ? 'unavailable' : 'recorded'}
            actions={<Link href="/terminal/evidence" className="sys-meta sys-meta--strong">Evidence →</Link>}
          >
            {detail.data.void ? (
              <StateBlock state="unavailable" title="This experiment is void" detail={detail.data.void_reason ? plainHead(detail.data.void_reason) : undefined} />
            ) : null}
            <table className="sys-table">
              <tbody>
                <tr><td>Generated</td><td className="num">{detail.data.generated_at ?? '—'}</td></tr>
                <tr><td>Fingerprint</td><td className="num" style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--t-micro)' }}>{detail.data.fingerprint ?? '—'}</td></tr>
                <tr><td>Features used</td><td className="num"><Value value={detail.data.features_used?.length ?? null} kind="count" /></td></tr>
                <tr><td>Dataset sources</td><td className="num"><Value value={detail.data.dataset_sources?.length ?? null} kind="count" /></td></tr>
                <tr><td>Folds</td><td className="num"><Value value={detail.data.fold_rows?.length ?? null} kind="count" /></td></tr>
              </tbody>
            </table>
          </Panel>

          <ExperimentEvidence
            integrity={detail.data.integrity as never}
            controls={detail.data.negative_controls as never}
            plan={detail.data.walk_forward_plan as never}
            costSensitivity={detail.data.cost_sensitivity as never}
            pbo={detail.data.probability_of_backtest_overfitting as never}
          />

          {detail.data.dataset_sources?.length ? (
            <Panel title="Dataset sources" subtitle="Point in time and survivorship, as recorded at run time" flush>
              <div className="sys-scroll-x">
                <table className="sys-table">
                  <thead>
                    <tr>
                      <th scope="col">Dataset</th><th scope="col">Role</th><th scope="col" className="num">Rows</th>
                      <th scope="col">From</th><th scope="col">To</th><th scope="col">Point in time</th><th scope="col">Survivorship</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.data.dataset_sources.map((d) => (
                      <tr key={`${d.dataset_id}-${d.role ?? ''}`}>
                        <td style={{ fontFamily: 'var(--font-mono)' }}>{d.dataset_id}</td>
                        <td>{d.role ?? '—'}</td>
                        <td className="num"><Value value={d.rows ?? null} kind="count" /></td>
                        <td className="num">{d.min_date ?? '—'}</td>
                        <td className="num">{d.max_date ?? '—'}</td>
                        <td><span className="sys-meta sys-meta--strong">{d.point_in_time_status ?? '—'}</span></td>
                        <td><span className="sys-meta sys-meta--strong">{d.survivorship_status ?? '—'}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          ) : null}
        </>
      )}
    </>
  )
}

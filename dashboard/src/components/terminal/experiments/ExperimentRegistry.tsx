/**
 * Experiment registry.
 *
 * Experiments were a developer artifact reachable through a validation page.
 * They are the product's evidence base and belong at the top level.
 *
 * A void experiment is shown, not filtered out. An experiment that was
 * invalidated is a fact about the research record, and a registry that quietly
 * omits its failures is not a registry.
 *
 * One table, one row per experiment: the registry's records and the study
 * summaries are read together, so the result and what a study found sit beside
 * its state rather than in a second table listing the same experiments again.
 */
'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'

import { Panel, StateBlock, Status, Value, type ResearchState } from '@/components/system'
import { DataTable, type DataColumn } from '@/components/system/DataTable'
import { readerError } from '@/lib/failure'
import { recordVisit } from '@/lib/research/history'
import { TableSkeleton } from '@/components/system/composition'
import ExperimentEvidence from './ExperimentEvidence'
import ExperimentRelations from './ExperimentRelations'
import type { ExperimentEdges } from '@/lib/research/relations'
import { readResource } from '@/lib/resource'
import { formatMoment } from '@/lib/quantity'
import { plainHead } from '@/lib/researchLabels'
import { resultLabel, runStateLabel, type HistoryPayload, type HistoryRow } from './ResearchHistory'
import EngineText from '@/components/system/EngineText'

export interface Row {
  experiment_id: string
  void: boolean
  void_reason?: string | null
  status?: string
  /** What the experiment set out to determine, from its own manifest. */
  objective?: string | null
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

/** One experiment, from whichever of the two records name it. */
export interface Study { id: string; reg?: Row; hist?: HistoryRow }

/** Every experiment either record names, newest first. */
export function mergeStudies(reg: Row[], hist: HistoryRow[]): Study[] {
  const byId = new Map<string, Study>()
  for (const r of reg) byId.set(r.experiment_id, { id: r.experiment_id, reg: r })
  for (const h of hist) byId.set(h.id, { ...(byId.get(h.id) ?? { id: h.id }), hist: h })
  return [...byId.values()].sort((a, b) => b.id.localeCompare(a.id, 'en', { numeric: true }))
}

export function studyState(s: Study): { word: string; state: ResearchState } {
  if (s.reg?.void) return { word: 'void', state: 'unavailable' }
  if (s.hist) return { word: runStateLabel(s.hist.status), state: s.hist.status === 'COMPLETE' ? 'recorded' : 'unknown' }
  const status = s.reg?.status ?? 'recorded'
  return { word: status, state: status === 'unreadable' ? 'unavailable' : 'recorded' }
}

/** The recorded result: the study's own classification, else the selection verdict. Never a pass by default. */
export function studyResult(s: Study): { word: string; passed: boolean } | null {
  if (s.hist?.status === 'COMPLETE') return { word: resultLabel(s.hist.result), passed: !s.hist.negative_or_inconclusive }
  if (s.reg?.verdict) return { word: s.reg.verdict, passed: Boolean(s.reg.verdict_passed) }
  return null
}

/**
 * Spent or untouched, from a flag a record actually carries: the registry's,
 * or a summary's when the study's manifest recorded it. Untouched, not sealed:
 * nothing has verified the holdout is intact, and those are different claims.
 */
export function studyHoldout(s: Study): 'spent' | 'untouched' | null {
  const flags = [s.reg?.holdout_touched, s.hist?.holdout_recorded_in_manifest ? s.hist.holdout_touched : undefined]
    .filter((v): v is boolean => typeof v === 'boolean')
  if (!flags.length) return null
  return flags.some(Boolean) ? 'spent' : 'untouched'
}

/** What a study found, in its summary's words; else what it set out to determine, or why it is void. */
export function studySummary(s: Study): string {
  const h = s.hist
  if (h) {
    // A title that only restates the run state ("Preregistered; not run") is
    // left to the State column beside it.
    const letters = (t: string) => t.toLowerCase().replace(/[^a-z]/g, '')
    const title = letters(h.title) === letters(runStateLabel(h.status)) ? ''
      : /[.?!]$/.test(h.title) ? `${h.title} ` : `${h.title}. `
    return `${title}${h.summary}${h.caveat ? ` Caveat: ${h.caveat.replace(/\.$/, '')}.` : ''}`
  }
  const reg = s.reg
  // A study whose results file is missing has no finding to show.
  if (reg?.status === 'unreadable') return 'Its results file could not be read.'
  const finding = reg?.void_reason ?? reg?.detail
  if (finding) {
    const text = plainHead(finding)
    return text.charAt(0).toUpperCase() + text.slice(1)
  }
  // An aim is not a result, so it is marked as one.
  if (reg?.objective) {
    const aim = plainHead(reg.objective)
    return `Aim: ${aim.charAt(0).toUpperCase()}${aim.slice(1)}`
  }
  return ''
}

export default function ExperimentRegistry({ linked }: { linked?: string }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [history, setHistory] = useState<HistoryPayload | null>(null)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(linked ?? null)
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
    readResource<HistoryPayload>('/api/quant/research-history', 'artifact')
      .then((d) => { if (alive) setHistory(d) })
      .catch((e: Error) => { if (alive) setHistoryError(e.message) })
    return () => { alive = false }
  }, [])

  // Only an experiment the registry holds has artifacts to read; a study that
  // was never run is answered from its summary, without a request.
  const recorded = rows?.some((r) => r.experiment_id === selected) ?? false
  useEffect(() => {
    if (!selected || !recorded) return
    let alive = true
    const id = selected
    readResource<Detail>(`/api/quant/experiments/${encodeURIComponent(id)}`, 'artifact')
      .then((d) => { if (alive) setDetail({ id, data: d }) })
      .catch((e: Error) => { if (alive) setDetailError({ id, message: e.message }) })
    return () => { alive = false }
  }, [selected, recorded])

  const columns: DataColumn<Study>[] = useMemo(() => [
    { key: 'id', header: 'Experiment', width: '12%', sort: (r) => r.id, text: (r) => r.id, render: (r) => <span className="sys-mono" style={{ whiteSpace: 'nowrap' }}>{r.id}</span> },
    {
      key: 'state', header: 'State', width: '15%', sort: (r) => studyState(r).word, text: (r) => studyState(r).word,
      render: (r) => { const st = studyState(r); return <Status state={st.state} label={st.word} /> },
    },
    /* The recorded result beside the state rather than a click away. EXP-007
       completed and did not produce a candidate, and those are two facts a
       reader of this table needs together. A study with no result has not
       been through selection: an em dash, never a pass. */
    {
      key: 'result', header: 'Result', width: '19%', sort: (r) => studyResult(r)?.word ?? '', text: (r) => studyResult(r)?.word ?? '',
      render: (r) => {
        const res = studyResult(r)
        return res
          ? <Status state={res.passed ? 'recorded' : 'blocked'} label={res.word} />
          : <span className="sys-null" title="No result is recorded for this experiment">—</span>
      },
    },
    {
      key: 'summary', header: 'What it found', text: studySummary,
      // Shown whole: a finding cut before its caveat reads better than it was.
      render: (r) => { const t = studySummary(r); return t ? <span className="sys-meta sys-note"><EngineText text={t} /></span> : <span className="sys-null">—</span> },
    },
    {
      key: 'holdout', header: 'Holdout', width: '10%', sort: (r) => studyHoldout(r) ?? '', text: (r) => studyHoldout(r) ?? '',
      render: (r) => {
        const h = studyHoldout(r)
        return h
          ? <span className="sys-meta sys-meta--strong">{h === 'spent' ? 'Spent' : 'Untouched'}</span>
          : <span className="sys-null" title="No record carries the holdout flag for this experiment">—</span>
      },
    },
  ], [])

  if (error && historyError) {
    return (
      <Panel title="Registry" state="unavailable">
        <StateBlock state="unavailable" title="The registry could not be read" detail={`${readerError(error)}. No list is shown in its place.`} />
      </Panel>
    )
  }
  // Both records settle before the table draws, so its columns do not change under the reader.
  if ((!rows && !error) || (!history && !historyError)) {
    return <Panel title="Registry" state="waking" flush><TableSkeleton rows={6} columns={4} /></Panel>
  }

  const studies = mergeStudies(rows ?? [], history?.experiments ?? [])
  const voided = studies.filter((s) => s.reg?.void).length
  const spent = studies.some((s) => studyHoldout(s) === 'spent')
  const subtitle = [
    `${studies.length} experiments`,
    `${voided} void`,
    history ? `${history.promoted_models} models promoted` : null,
    history ? `holdout ${spent ? 'spent' : 'untouched'} (${history.holdout.window})` : null,
  ].filter(Boolean).join(' · ')

  return (
    <>
      {/* Void experiments are counted and listed, never dropped: an
          invalidated run is a fact about the record. */}
      <Panel title="Registry" subtitle={subtitle} flush>
        <DataTable
          columns={columns} rows={studies} rowKey={(r) => r.id}
          density="compact" filterPlaceholder="Filter experiments"
          selectedKey={selected ?? undefined}
          revealed={Boolean(linked)}
          onSelect={(r) => {
            setSelected(r.id)
            recordVisit({ kind: 'experiment', id: r.id, label: r.id, detail: studyState(r).word })
          }}
        />
        {error ? (
          <p className="wl-note">The registry could not be read ({readerError(error)}), so these are the study summaries alone and none can be opened.</p>
        ) : historyError ? (
          <p className="wl-note">The study summaries could not be read ({readerError(historyError)}), so results and findings are the registry&apos;s own.</p>
        ) : !selected ? (
          <p className="wl-note">Choose an experiment to read its dataset sources, the features it used and its fold results.</p>
        ) : null}
      </Panel>

      {!selected || error ? null : !recorded ? (
        <Panel title="Experiment" subtitle={selected}>
          <StateBlock
            state="unknown"
            title={studies.find((s) => s.id === selected)?.hist ? 'No run was recorded' : 'Nothing was recorded'}
            detail={`${selected} is ${(() => { const h = studies.find((s) => s.id === selected)?.hist; return h ? runStateLabel(h.status).replace(' · ', ' and ') : 'not in the registry' })()}, so it has no dataset sources, features or folds to read.`}
          />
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
            <table className="sys-table sys-table--kv">
              <tbody>
                <tr><td>Generated</td><td><span className="sys-num" title={detail.data.generated_at ?? undefined}>{formatMoment(detail.data.generated_at)}</span></td></tr>
                <tr><td>Fingerprint</td><td>{detail.data.fingerprint ? <span className="sys-mono">{detail.data.fingerprint}</span> : <span className="sys-null">—</span>}</td></tr>
                <tr><td>Features used</td><td><Value value={detail.data.features_used?.length ?? null} kind="count" /></td></tr>
                <tr><td>Dataset sources</td><td><Value value={detail.data.dataset_sources?.length ?? null} kind="count" /></td></tr>
                <tr><td>Folds</td><td><Value value={detail.data.fold_rows?.length ?? null} kind="count" /></td></tr>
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

          {/* What this experiment is connected to, from the artifact read above. */}
          <ExperimentRelations experimentId={selected} edges={detail.data as ExperimentEdges} />
        </>
      )}
    </>
  )
}

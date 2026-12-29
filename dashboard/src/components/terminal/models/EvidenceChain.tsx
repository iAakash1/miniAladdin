/**
 * Model evidence chain.
 *
 * The question a model workspace has to answer is not "which model is best".
 * It is "should I trust this one", and the honest answer is usually a list of
 * things that have not been established yet.
 *
 * So the leaderboard is demoted to a selector and the workspace is the chain:
 * data, label, validation geometry, signal quality, portfolio behaviour after
 * costs, multiple-testing correction, and finally promotion — with the gates
 * that are unmet shown as the headline rather than buried under a rank.
 *
 * Every field comes from /api/ml/registry, which records all of this already
 * and which nothing in the product had ever called. `thresholds_not_met` is
 * the registry's own answer to "why is this blocked"; it is rendered verbatim,
 * including its "not recorded" entries, because absent evidence failing a gate
 * is the behaviour and not a gap in the display.
 */
'use client'

import { useEffect, useMemo, useState } from 'react'

import Link from 'next/link'

import { Grid, Panel, Section, StateBlock, Status, Value, type ResearchState } from '@/components/system'
import { DataTable, type DataColumn } from '@/components/system/DataTable'
import { readerError } from '@/lib/failure'
import { recordVisit, togglePin } from '@/lib/research/history'
import { TableSkeleton } from '@/components/system/composition'
import Inspector from '@/components/system/Inspector'
import type { ResearchObject } from '@/lib/research/objects'
import { readResource } from '@/lib/resource'
import { researchLabel } from '@/lib/researchLabels'
import { targetName, modelName, versionOf } from '@/lib/text'

interface LeaderboardRow {
  key: string
  model_id: string
  label: string
  status: string
  mean_ic: number | null
  ic_t_stat: number | null
  fold_ic_positive_rate: number | null
  net_sharpe: number | null
  net_cagr: number | null
  max_drawdown: number | null
  annualised_turnover: number | null
  cost_share_of_gross?: number | null
}

interface Entry {
  key: string
  model_id: string
  label: string
  status: string
  version?: string
  task?: string
  features?: string[] | number
  seed?: number | null
  fingerprint?: string
  dataset_version?: string
  dataset_sources?: unknown[]
  training_start?: string
  training_end?: string
  validation_methodology?: string
  walk_forward?: Record<string, unknown>
  baseline_comparison?: Record<string, unknown>
  backtest?: Record<string, unknown>
  holdout_metrics?: Record<string, unknown>
  multiple_testing?: Record<string, unknown>
  leakage_evidence?: Record<string, unknown>
  reproducibility?: Record<string, unknown>
  thresholds_not_met?: Record<string, unknown>
  candidate_thresholds_not_met?: Record<string, unknown>
  eligible_for?: string[]
  git_commit?: string
  created_at?: string
}

interface Registry {
  status?: string
  summary: { entries: number; by_status: Record<string, number>; labels: string[]; path: string }
  leaderboard: LeaderboardRow[]
  entries: Entry[]
  promotion_gates: Record<string, string[]>
}

function statusState(status: string): ResearchState {
  switch (status) {
    case 'production': return 'production'
    case 'production_candidate': return 'candidate'
    case 'validated': return 'candidate'
    case 'retired': return 'retired'
    default: return 'experimental'
  }
}

/** A gate outcome. "not recorded" is a distinct thing from a numeric failure. */
function GateRow({ name, observed }: { name: string; observed: unknown }) {
  const missing = observed === 'not recorded' || observed === null || observed === undefined
  return (
    <tr>
      <td title={name}>{researchLabel(name)}</td>
      <td className="num">
        {missing
          ? <span className="sys-num sys-null" title="No value was recorded. Absent evidence is not passing evidence, so the gate is unmet.">Not recorded</span>
          : typeof observed === 'number'
            ? <Value value={observed} digits={4} tone />
            : <span className="sys-num sys-neg">{String(observed)}</span>}
      </td>
      <td><Status state="blocked" label="unmet" /></td>
    </tr>
  )
}

function KeyValues({ data }: { data: Record<string, unknown> | undefined }) {
  const rows = Object.entries(data ?? {})
  if (!rows.length) {
    return <span className="sys-meta">Not recorded</span>
  }
  return (
    <table className="sys-table">
      <tbody>
        {rows.map(([k, v]) => (
          <tr key={k}>
            <td style={{ width: '55%' }} title={k}>{researchLabel(k)}</td>
            <td className="num">
              {typeof v === 'number'
                ? <Value value={v} digits={4} />
                : v === null || v === undefined
                  ? <span className="sys-null">—</span>
                  : <span className="sys-meta sys-meta--strong">{String(v)}</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default function EvidenceChain({ linked }: { linked?: string }) {
  const [registry, setRegistry] = useState<Registry | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [inspecting, setInspecting] = useState<ResearchObject | null>(null)

  useEffect(() => {
    let alive = true
    readResource<Registry>('/api/ml/registry', 'artifact')
      .then((d) => {
        if (!alive) return
        setRegistry(d)
        // A link names a registry entry or a model; a model opens its first entry.
        const named = linked ? d.leaderboard.find((r) => r.key === linked || r.model_id === linked) : undefined
        if (named) setSelected(named.key)
      })
      .catch((e: Error) => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [linked])

  const columns: DataColumn<LeaderboardRow>[] = useMemo(() => [
    // Named as the gates name it; the registry id is on hover and still filters.
    { key: 'model', header: 'Model', width: '26%', sort: (r) => modelName(r.model_id), text: (r) => `${modelName(r.model_id)} ${r.model_id}`, render: (r) => (
      <span title={r.model_id}>
        {modelName(r.model_id)}
        {versionOf(r.key) ? <span className="sys-meta"> v{versionOf(r.key)}</span> : null}
      </span>
    ) },
    { key: 'label', header: 'Target', width: '14%', sort: (r) => r.label, text: (r) => `${targetName(r.label)} ${r.label}`, render: (r) => <span className="sys-meta sys-meta--strong" title={r.label}>{targetName(r.label)}</span> },
    { key: 'status', header: 'Status', width: '14%', sort: (r) => r.status, text: (r) => r.status, render: (r) => <Status state={statusState(r.status)} label={r.status} /> },
    { key: 'ic', header: 'Mean IC', unit: 'rank corr.', numeric: true, sort: (r) => r.mean_ic, render: (r) => <Value measure="mean_ic" kind="ic" value={r.mean_ic} digits={4} signed tone /> },
    { key: 't', header: 'IC t-stat', unit: 'Newey-West', numeric: true, sort: (r) => r.ic_t_stat, render: (r) => <Value measure="ic_t_stat" kind="tstat" value={r.ic_t_stat} digits={2} signed /> },
    { key: 'ns', header: 'Net Sharpe', unit: 'after costs', numeric: true, sort: (r) => r.net_sharpe, render: (r) => <Value measure="net_sharpe" kind="sharpe" value={r.net_sharpe} digits={3} signed tone /> },
    { key: 'dd', header: 'Max DD', unit: 'return', numeric: true, sort: (r) => r.max_drawdown, render: (r) => <Value measure="max_drawdown" kind="drawdown" value={r.max_drawdown} digits={3} tone /> },
    { key: 'to', header: 'Turnover', unit: 'ann. one-way', numeric: true, sort: (r) => r.annualised_turnover, render: (r) => <Value measure="annualised_turnover" kind="multiple" value={r.annualised_turnover} digits={2} unit="×" /> },
    { key: 'fold', header: 'Fold IC positive', unit: 'share', numeric: true, optional: true, sort: (r) => r.fold_ic_positive_rate, render: (r) => <Value value={r.fold_ic_positive_rate} digits={3} /> },
    { key: 'cagr', header: 'Net CAGR', unit: 'ann. return', numeric: true, optional: true, sort: (r) => r.net_cagr, render: (r) => <Value value={r.net_cagr} digits={4} signed tone /> },
  ], [])

  if (error) {
    return (
      <Panel title="Model registry" state="unavailable">
        <StateBlock
          state="unavailable"
          title="The registry could not be read"
          detail={`${readerError(error)}. No leaderboard is shown in its place — a registry that cannot be read is not a registry with no models in it.`}
        />
      </Panel>
    )
  }
  if (!registry) {
    return <Panel title="Registry" state="waking" flush><TableSkeleton rows={12} columns={8} /></Panel>
  }

  const entry = registry.entries.find((e) => e.key === selected)
  const unmet = Object.entries(entry?.thresholds_not_met ?? {})
  const candidateUnmet = Object.entries(entry?.candidate_thresholds_not_met ?? {})
  const by = registry.summary.by_status

  const inspectedEntry = inspecting
    ? registry.entries.find((e) => e.model_id === inspecting.id)
    : undefined

  return (
    <>
      {inspecting && inspectedEntry ? (
        <Inspector
          object={inspecting}
          state={statusState(inspectedEntry.status)}
          onClose={() => setInspecting(null)}
          sections={[
            {
              title: 'Identity',
              fields: [
                { label: 'Label', value: inspectedEntry.label },
                { label: 'Task', value: inspectedEntry.task ?? '—' },
                { label: 'Status', value: inspectedEntry.status },
                { label: 'Dataset version', value: inspectedEntry.dataset_version ?? '—' },
                { label: 'Training', value: `${inspectedEntry.training_start ?? '—'} → ${inspectedEntry.training_end ?? '—'}` },
                { label: 'Eligible for', value: inspectedEntry.eligible_for?.join(', ') || 'nothing' },
              ],
            },
            {
              title: 'Unmet gates',
              body: Object.keys(inspectedEntry.thresholds_not_met ?? {}).length ? (
                <table className="sys-table">
                  <tbody>
                    {Object.entries(inspectedEntry.thresholds_not_met ?? {}).map(([k, v]) => (
                      <tr key={k}>
                        <td style={{ fontFamily: 'var(--font-mono)' }}>{k}</td>
                        <td className="num">
                          {v === 'not recorded'
                            ? <span className="sys-null">Not recorded</span>
                            : <span className="sys-neg">{String(v)}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <span className="sys-meta">none recorded</span>,
            },
          ]}
          actions={
            <>
              <Link href="/terminal/gates" className="sys-btn">Gate matrix</Link>
              <Link href="/terminal/compare" className="sys-btn">Compare</Link>
              <Link
                href={`/terminal/provenance?label=${encodeURIComponent(inspectedEntry.label)}&model=${encodeURIComponent(inspectedEntry.model_id)}`}
                className="sys-btn"
              >
                Provenance
              </Link>
            </>
          }
        />
      ) : null}

      <Panel
        title="Registry"
        subtitle={`${registry.leaderboard.length} entries · ${by.experimental ?? 0} experimental · ${registry.summary.labels.map(targetName).join(', ')}`}
        flush
        source={registry.summary.path}
        actions={
          <>
            <Link href="/terminal/gates" className="sys-meta sys-meta--strong">Gate matrix →</Link>
            <Link href="/terminal/compare" className="sys-meta sys-meta--strong">Compare →</Link>
            <Link href="/terminal/experiments" className="sys-meta sys-meta--strong">Experiments →</Link>
            <Link href="/terminal/provenance" className="sys-meta sys-meta--strong">Provenance →</Link>
          </>
        }
      >
        <DataTable
          columns={columns}
          rows={registry.leaderboard}
          rowKey={(r) => r.key}
          density="compact"
          filterPlaceholder="Filter models"
          initialSort={{ key: 't', direction: 'desc' }}
          selectedKey={selected ?? undefined}
          revealed={Boolean(linked)}
          onSelect={(r) => {
            setSelected(r.key)
            const obj = { kind: 'model' as const, id: r.model_id, label: r.model_id, detail: r.label, state: r.status }
            recordVisit(obj)
            setInspecting(obj)
          }}
          actions={[
            {
              label: 'Inspect', glyph: 'i', key: 'i', title: 'Open the inspector without leaving the table',
              onAct: (r) => setInspecting({ kind: 'model', id: r.model_id, label: r.model_id, detail: r.label, state: r.status }),
            },
            {
              label: 'Pin', glyph: '◆', key: 'p', title: 'Pin to the rail',
              onAct: (r) => togglePin({ kind: 'model', id: r.model_id, label: r.model_id, detail: r.label, state: r.status }),
            },
          ]}
        />
      </Panel>

      {!entry ? (
        <Panel title="Selected model">
          <p className="sys-empty">
            Choose a row in the registry to see that model&apos;s evidence: its data, its
            validation, its behavior after costs, its multiple-testing correction, and
            the gates standing between it and promotion.
          </p>
        </Panel>
      ) : (
        <>
          <Panel
            title="Promotion"
            subtitle={entry.model_id}
            state={statusState(entry.status)}
            actions={
              entry.eligible_for?.length
                ? <span className="sys-meta">eligible for: {entry.eligible_for.join(', ')}</span>
                : null
            }
          >
            {unmet.length || candidateUnmet.length ? (
              <Grid variant="halves">
                <Section title={`Production gates unmet (${unmet.length})`}>
                  <div className="sys-scroll-x">
                    <table className="sys-table">
                      <thead><tr><th scope="col">Gate</th><th scope="col" className="num">Observed</th><th scope="col">Outcome</th></tr></thead>
                      <tbody>{unmet.map(([k, v]) => <GateRow key={k} name={k} observed={v} />)}</tbody>
                    </table>
                  </div>
                </Section>
                <Section title={`Candidate gates unmet (${candidateUnmet.length})`}>
                  {candidateUnmet.length ? (
                    <div className="sys-scroll-x">
                      <table className="sys-table">
                        <thead><tr><th scope="col">Gate</th><th scope="col" className="num">Observed</th><th scope="col">Outcome</th></tr></thead>
                        <tbody>{candidateUnmet.map(([k, v]) => <GateRow key={k} name={k} observed={v} />)}</tbody>
                      </table>
                    </div>
                  ) : <span className="sys-meta">None</span>}
                </Section>
              </Grid>
            ) : (
              <StateBlock
                state="candidate"
                title="No unmet gate is recorded for this entry"
                detail="Either every threshold was met, or none was evaluated. The registry does not distinguish those, so this is not on its own evidence of clearance."
              />
            )}
            <p className="sys-caption">
              A gate with no recorded value counts as unmet. Absent evidence is not
              passing evidence, and treating it as such is how an unmeasured model
              reaches production.
            </p>
          </Panel>

          <Grid variant="halves">
            <Panel title="Data and label">
              <table className="sys-table">
                <tbody>
                  <tr><td>Label</td><td className="num">{entry.label}</td></tr>
                  <tr><td>Task</td><td className="num">{entry.task ?? '—'}</td></tr>
                  <tr><td>Features</td><td className="num"><Value value={Array.isArray(entry.features) ? entry.features.length : entry.features ?? null} kind="count" /></td></tr>
                  <tr><td>Dataset version</td><td className="num">{entry.dataset_version ?? '—'}</td></tr>
                  <tr><td>Training start</td><td className="num">{entry.training_start ?? '—'}</td></tr>
                  <tr><td>Training end</td><td className="num">{entry.training_end ?? '—'}</td></tr>
                  <tr><td>Seed</td><td className="num"><Value value={entry.seed ?? null} kind="count" /></td></tr>
                </tbody>
              </table>
            </Panel>

            <Panel title="Validation geometry">
              {entry.validation_methodology ? (
                <p style={{ margin: '0 0 var(--d-2)', fontSize: 'var(--t-meta)', color: 'var(--ink-muted)', lineHeight: 'var(--lh-body)' }}>
                  {entry.validation_methodology}
                </p>
              ) : null}
              <KeyValues data={entry.walk_forward} />
            </Panel>

            <Panel title="Portfolio after costs">
              <KeyValues data={entry.backtest} />
            </Panel>

            <Panel title="Multiple testing">
              <KeyValues data={entry.multiple_testing} />
            </Panel>

            <Panel title="Holdout">
              <KeyValues data={entry.holdout_metrics} />
            </Panel>

            <Panel title="Leakage and reproducibility">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--d-3)' }}>
                <Section title="Leakage evidence"><KeyValues data={entry.leakage_evidence} /></Section>
                <Section title="Reproducibility"><KeyValues data={entry.reproducibility} /></Section>
              </div>
            </Panel>
          </Grid>
        </>
      )}
    </>
  )
}

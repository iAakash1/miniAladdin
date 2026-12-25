'use client'

import { yesNo } from '@/lib/format'
import { useEffect, useMemo, useState } from 'react'

import { DataTable, type DataColumn } from '@/components/system/DataTable'
import { Panel, Prose, StateBlock, Status, Strip, Value } from '@/components/system'
import { plainWords } from '@/components/system/state-meaning'
import { StripSkeleton, TableSkeleton } from '@/components/system/composition'
import { readerError } from '@/lib/failure'
import { readResource } from '@/lib/resource'
import { modelName } from '@/lib/text'

interface FamilyRow {
  family: string
  model_name: string
  route: string
  configurations: Array<Record<string, unknown>>
  status: 'READY' | 'BLOCKED'
  reason: string
}

interface TrialRow {
  trial_id: string
  phase: string
  model_family: string
  model_name: string
  outer_fold: number
  status: string
  hyperparameters: Record<string, unknown>
  metrics: {
    mean_rank_ic?: number | null
    hac_t_stat?: number | null
    train_validation_ic_gap?: number | null
    runtime_warnings?: string[]
  }
  runtime: { wall_seconds?: number | null }
}

interface RetainedTrialRow extends TrialRow {
  error?: string | null
  git_commit: string
}

interface Payload {
  status: string
  message?: string
  campaign_id: string
  research_status: string
  campaign_stage: string
  trials: number
  statuses: Record<string, number>
  declared_families: FamilyRow[]
  completed_trials: TrialRow[]
  retained_noncomplete_trials: RetainedTrialRow[]
  smoke_outcome: {
    outer_evaluations: number
    positive_outer_rank_ic: number
    negative_outer_rank_ic: number
    candidate_eligible: boolean
    reason: string
  }
  dataset: {
    dataset_id: string
    feature_set_id: string
    integrity_status: string
    revenue_affected_feature_sets: string
  }
  holdout: { start: string; end: string; touched: boolean }
  exp012: { status: string }
  campaign_results?: CampaignResults | null
}

interface ModelCard {
  model: string
  family: string
  research_status: string
  ordering: {
    mean_rank_ic?: number | null
    hac_t_stat?: number | null
    icir?: number | null
    positive_fold_count: number
    worst_fold_rank_ic?: number | null
    train_validation_ic_gap?: number | null
    overfit_warning: boolean
  }
  economics: {
    cost_sweep: Record<string, {
      gross_sharpe?: number | null
      net_sharpe?: number | null
      annualised_turnover?: number | null
      net_max_drawdown?: number | null
      cost_share_of_gross?: number | null
    }>
  }
  runtime: { outer_wall_seconds?: number | null }
  method_commit: string
}

interface CampaignResults {
  outer_oos_only: boolean
  method_commit: string
  models: Record<string, ModelCard>
  prediction_diversity: Record<string, Record<string, number>>
  multiple_testing: {
    total_registry_attempts: number
    hyperparameter_trials: number
    inner_fits: number
    outer_evaluations: number
    invalid_trials: number
    failed_trials: number
    pbo_selected_family_returns?: { pbo?: number | null }
  }
  candidate_eligibility: { count: number; status: string }
  ensemble: { status: string; reason?: string }
}

const fmt = (value: number | null | undefined, digits = 4) =>
  value === null || value === undefined ? '—' : value.toFixed(digits)

/** What every ready model says of itself; its "Ready" already says it. */
const READY_REASON = 'declared search space is executable on its assigned route'

/**
 * A sentence the backend wrote, as a person reads it: a leading code such as
 * INVALID_METHOD in words, a capital at the front, and anything in backticks
 * set in the code face rather than shown with its backticks.
 */
function Said({ text }: { text: string }) {
  const coded = /^([A-Z][A-Z_]+):\s*(.*)$/.exec(text)
  const words = coded ? `${plainWords(coded[1])}: ${coded[2]}` : text
  const sentence = words.charAt(0).toUpperCase() + words.slice(1)
  return <>{sentence.split('`').map((part, i) => (i % 2 ? <span key={i} className="sys-mono">{part}</span> : part))}</>
}

/** One model's rank IC on each outer fold, read across. */
interface FoldRow { model: string; folds: Array<number | null>; mean: number | null; positive: number; scored: number }

function foldGrid(trials: TrialRow[]): { rows: FoldRow[]; folds: number } {
  const valid = trials.filter((t) => Number.isInteger(t.outer_fold) && t.outer_fold >= 0)
  const folds = valid.reduce((n, t) => Math.max(n, t.outer_fold + 1), 0)
  const rows = new Map<string, FoldRow>()
  for (const t of valid) {
    const row = rows.get(t.model_name) ?? { model: t.model_name, folds: Array<number | null>(folds).fill(null), mean: null, positive: 0, scored: 0 }
    rows.set(t.model_name, row)
    const ic = t.metrics.mean_rank_ic
    if (typeof ic === 'number' && Number.isFinite(ic)) row.folds[t.outer_fold] = ic
  }
  for (const row of rows.values()) {
    const values = row.folds.filter((v): v is number => v !== null)
    row.scored = values.length
    row.positive = values.filter((v) => v > 0).length
    row.mean = values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null
  }
  return { rows: [...rows.values()], folds }
}

/** Trials set aside for the same reason, counted once. */
interface SetAside { key: string; status: string; reason: string; trials: number; models: string[]; folds: number[]; commits: string[] }

function setAside(trials: RetainedTrialRow[]): SetAside[] {
  const groups = new Map<string, SetAside>()
  for (const t of trials) {
    const reason = t.error ?? ''
    const key = `${t.status}\u0000${reason}`
    const group = groups.get(key) ?? { key, status: t.status, reason, trials: 0, models: [], folds: [], commits: [] }
    groups.set(key, group)
    group.trials += 1
    if (!group.models.includes(t.model_name)) group.models.push(t.model_name)
    if (!group.folds.includes(t.outer_fold)) group.folds.push(t.outer_fold)
    const commit = t.git_commit.slice(0, 8)
    if (!group.commits.includes(commit)) group.commits.push(commit)
  }
  return [...groups.values()].sort((x, y) => y.trials - x.trials)
}

export default function ModelLab() {
  const [data, setData] = useState<Payload | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    readResource<Payload>('/api/quant/model-lab', 'artifact')
      .then((payload) => { if (alive) setData(payload) })
      .catch((reason: Error) => { if (alive) setError(reason.message) })
    return () => { alive = false }
  }, [])

  const familyColumns: DataColumn<FamilyRow>[] = useMemo(() => [
    { key: 'family', header: 'Family', text: (row) => `${plainWords(row.family)} ${row.family}`, render: (row) => plainWords(row.family) },
    { key: 'model', header: 'Model', text: (row) => `${modelName(row.model_name)} ${row.model_name}`, render: (row) => <span title={row.model_name}>{modelName(row.model_name)}</span> },
    { key: 'route', header: 'Compute', text: (row) => `${plainWords(row.route)} ${row.route}`, render: (row) => <span className="sys-meta">{plainWords(row.route)}</span> },
    { key: 'space', header: 'Declared configs', sort: (row) => row.configurations.length, text: (row) => String(row.configurations.length), render: (row) => row.configurations.length },
    { key: 'state', header: 'State', text: (row) => row.status, render: (row) => <Status state={row.status === 'READY' ? 'experimental' : 'blocked'} label={row.status} /> },
    {
      key: 'reason', header: 'Blocked by', text: (row) => (row.reason === READY_REASON ? '' : row.reason),
      render: (row) => (row.reason === READY_REASON ? null : <span className="sys-meta"><Said text={row.reason} /></span>),
    },
  ], [])

  const outer = useMemo(() => data?.completed_trials.filter((trial) => trial.phase === 'OUTER_EVALUATION') ?? [], [data])
  const grid = useMemo(() => foldGrid(outer), [outer])
  const gridColumns: DataColumn<FoldRow>[] = useMemo(() => [
    { key: 'model', header: 'Model', text: (row) => `${modelName(row.model)} ${row.model}`, render: (row) => <span title={row.model}>{modelName(row.model)}</span> },
    ...Array.from({ length: grid.folds }, (_, fold): DataColumn<FoldRow> => ({
      key: `fold${fold}`, header: `Fold ${fold}`, numeric: true,
      sort: (row) => row.folds[fold],
      text: (row) => fmt(row.folds[fold], 3),
      render: (row) => <Value value={row.folds[fold]} digits={3} signed tone={false} />,
    })),
    { key: 'mean', header: 'Mean', numeric: true, sort: (row) => row.mean, text: (row) => fmt(row.mean, 3), render: (row) => <Value value={row.mean} digits={3} signed tone /> },
    { key: 'positive', header: 'Positive folds', numeric: true, sort: (row) => row.positive, text: (row) => `${row.positive} of ${row.scored}`, render: (row) => `${row.positive} of ${row.scored}` },
  ], [grid.folds])
  const trialColumns: DataColumn<TrialRow>[] = useMemo(() => [
    { key: 'model', header: 'Model', text: (row) => `${modelName(row.model_name)} ${row.model_name}`, render: (row) => <span title={row.model_name}>{modelName(row.model_name)}</span> },
    { key: 'fold', header: 'Outer fold', numeric: true, sort: (row) => row.outer_fold, text: (row) => String(row.outer_fold), render: (row) => row.outer_fold },
    { key: 'ic', header: 'Rank IC', numeric: true, sort: (row) => row.metrics.mean_rank_ic ?? null, text: (row) => fmt(row.metrics.mean_rank_ic, 3), render: (row) => <Value value={row.metrics.mean_rank_ic ?? null} digits={3} signed tone={false} /> },
    { key: 't', header: 'HAC t', numeric: true, sort: (row) => row.metrics.hac_t_stat ?? null, text: (row) => fmt(row.metrics.hac_t_stat, 2), render: (row) => <Value value={row.metrics.hac_t_stat ?? null} digits={2} signed tone={false} /> },
    { key: 'gap', header: 'Train − validation IC', numeric: true, sort: (row) => row.metrics.train_validation_ic_gap ?? null, text: (row) => fmt(row.metrics.train_validation_ic_gap, 3), render: (row) => <Value value={row.metrics.train_validation_ic_gap ?? null} digits={3} signed tone={false} /> },
    { key: 'runtime', header: 'Runtime', numeric: true, sort: (row) => row.runtime.wall_seconds ?? null, text: (row) => fmt(row.runtime.wall_seconds, 1), render: (row) => <span className="sys-meta">{fmt(row.runtime.wall_seconds, 1)} s</span> },
  ], [])
  const setAsideGroups = useMemo(() => setAside(data?.retained_noncomplete_trials ?? []), [data])


  const modelCards = Object.values(data?.campaign_results?.models ?? {})
  const cardColumns: DataColumn<ModelCard>[] = useMemo(() => [
    { key: 'model', header: 'Model', text: (row) => `${modelName(row.model)} ${row.model}`, render: (row) => <span title={row.model}>{modelName(row.model)}</span> },
    { key: 'ic', header: 'Mean rank IC', sort: (row) => row.ordering.mean_rank_ic ?? null, text: (row) => fmt(row.ordering.mean_rank_ic), render: (row) => <span className="sys-num">{fmt(row.ordering.mean_rank_ic)}</span> },
    { key: 'hac', header: 'HAC t', sort: (row) => row.ordering.hac_t_stat ?? null, text: (row) => fmt(row.ordering.hac_t_stat, 2), render: (row) => <span className="sys-num">{fmt(row.ordering.hac_t_stat, 2)}</span> },
    { key: 'folds', header: '+ folds', sort: (row) => row.ordering.positive_fold_count, text: (row) => String(row.ordering.positive_fold_count), render: (row) => `${row.ordering.positive_fold_count}/8` },
    { key: 'worst', header: 'Worst fold', sort: (row) => row.ordering.worst_fold_rank_ic ?? null, text: (row) => fmt(row.ordering.worst_fold_rank_ic), render: (row) => <span className="sys-num">{fmt(row.ordering.worst_fold_rank_ic)}</span> },
    { key: 'gap', header: 'Train − validation', sort: (row) => row.ordering.train_validation_ic_gap ?? null, text: (row) => fmt(row.ordering.train_validation_ic_gap), render: (row) => <Status state={row.ordering.overfit_warning ? 'blocked' : 'recorded'} label={fmt(row.ordering.train_validation_ic_gap)} /> },
    { key: 'net', header: 'Net Sharpe · 10 bp', sort: (row) => row.economics.cost_sweep['10bp']?.net_sharpe ?? null, text: (row) => fmt(row.economics.cost_sweep['10bp']?.net_sharpe), render: (row) => <span className="sys-num">{fmt(row.economics.cost_sweep['10bp']?.net_sharpe)}</span> },
    { key: 'turnover', header: 'Turnover', sort: (row) => row.economics.cost_sweep['10bp']?.annualised_turnover ?? null, text: (row) => fmt(row.economics.cost_sweep['10bp']?.annualised_turnover, 2), render: (row) => <span className="sys-num">{fmt(row.economics.cost_sweep['10bp']?.annualised_turnover, 2)}×</span> },
    { key: 'runtime', header: 'Outer runtime', sort: (row) => row.runtime.outer_wall_seconds ?? null, text: (row) => fmt(row.runtime.outer_wall_seconds, 1), render: (row) => <span className="sys-meta">{fmt(row.runtime.outer_wall_seconds, 1)} s</span> },
  ], [])

  const diversityRows = Object.entries(data?.campaign_results?.prediction_diversity ?? {}).map(([model, values]) => ({ model, values }))
  const diversityModels = Object.keys(data?.campaign_results?.prediction_diversity ?? {})
  const diversityColumns: DataColumn<{ model: string; values: Record<string, number> }>[] = [
    { key: 'model', header: 'Model', text: (row) => `${modelName(row.model)} ${row.model}`, render: (row) => <span title={row.model}>{modelName(row.model)}</span> },
    ...diversityModels.map((model) => ({
      key: model, header: modelName(model), sort: (row: { values: Record<string, number> }) => row.values[model] ?? null,
      text: (row: { values: Record<string, number> }) => fmt(row.values[model], 2),
      render: (row: { values: Record<string, number> }) => <span className="sys-num">{fmt(row.values[model], 2)}</span>,
    })),
  ]

  if (error) {
    return (
      <Panel title="Model search" state="unavailable">
        <StateBlock state="unavailable" title="The model search could not be read" detail={`${readerError(error)}.`} />
      </Panel>
    )
  }
  if (!data) {
    return (
      <>
        <StripSkeleton items={5} />
        <Panel title="Model search" state="waking" flush><TableSkeleton rows={8} columns={6} /></Panel>
      </>
    )
  }
  if (data.status !== 'AVAILABLE') {
    return (
      <Panel title="Model search" state="unknown">
        <StateBlock state="unknown" title="No model search is configured" detail={data.message} />
      </Panel>
    )
  }

  return (
    <>
      {/* The search's own counts lead the page: how many families were
          declared and how many trials stand behind everything below. */}
      <Strip metrics={[
        { label: 'Declared models', value: data.declared_families.length, kind: 'count' },
        { label: 'Recorded trials', value: data.trials, kind: 'count' },
        { label: 'Complete', value: data.statuses.COMPLETE ?? 0, kind: 'count' },
        { label: 'Failed', value: data.statuses.FAILED ?? 0, kind: 'count' },
        { label: 'Invalid', value: data.statuses.INVALID ?? 0, kind: 'count' },
      ]} />

      <Panel
        title="Model search"
        subtitle="Nested cross-validation over time"
        state="experimental"
        badge={data.campaign_stage}
        badgeTone="muted"
      >
        <Prose>
          Exploratory. Each model&apos;s settings are chosen inside its own training window, then
          scored once on the window that follows. Nothing is ranked as a winner and nothing is
          promoted automatically.
        </Prose>
        <table className="sys-table sys-table--kv">
          <tbody>
            <tr><td>Campaign</td><td><span className="sys-mono">{data.campaign_id}</span></td></tr>
            <tr>
              <td>Outer evaluations</td>
              <td>
                {data.smoke_outcome.positive_outer_rank_ic} of {data.smoke_outcome.outer_evaluations} with a positive rank IC
              </td>
            </tr>
            <tr><td>Eligible for promotion</td><td>{yesNo(data.smoke_outcome.candidate_eligible)}</td></tr>
            {data.campaign_results ? null : (
              <tr><td>Side-by-side comparison</td><td>Waits for all eight outer folds</td></tr>
            )}
            <tr>
              <td>Final holdout</td>
              <td>{data.holdout.touched ? 'Touched' : 'Not touched'}, <span className="sys-num">{data.holdout.start}</span> to <span className="sys-num">{data.holdout.end}</span></td>
            </tr>
            <tr>
              <td>Dataset</td>
              <td><span className="sys-mono">{data.dataset.dataset_id}</span>, {plainWords(data.dataset.integrity_status).toLowerCase()}</td>
            </tr>
            <tr><td>Feature set</td><td><span className="sys-mono">{data.dataset.feature_set_id}</span></td></tr>
            <tr><td>Revenue-affected features</td><td>{plainWords(data.dataset.revenue_affected_feature_sets)}</td></tr>
            <tr><td><span className="sys-mono">EXP-012</span></td><td>{data.exp012.status === 'BLOCKED_NOT_PREPARED' ? 'Blocked, not yet prepared' : plainWords(data.exp012.status)}</td></tr>
          </tbody>
        </table>
        <Prose size="fine"><Said text={data.smoke_outcome.reason} /></Prose>
      </Panel>

      <Panel
        title="Declared models"
        subtitle={`${data.declared_families.filter((row) => row.status === 'READY').length} ready to run, ${data.declared_families.filter((row) => row.status !== 'READY').length} blocked`}
        flush
      >
        <DataTable columns={familyColumns} rows={data.declared_families} rowKey={(row) => row.model_name} density="compact" filterPlaceholder="Filter model families" />
      </Panel>

      {data.campaign_results ? (
        <>
          <Panel title="Model cards" subtitle="Out of sample, over all eight outer folds" flush>
            <DataTable columns={cardColumns} rows={modelCards} rowKey={(row) => row.model} density="compact" filterPlaceholder="Compare completed model cards" />
          </Panel>
          <Panel title="Multiple testing" subtitle="How much searching stands behind these results">
            <Strip metrics={[
              { label: 'Registry attempts', value: data.campaign_results.multiple_testing.total_registry_attempts, kind: 'count' },
              { label: 'Hyperparameter trials', value: data.campaign_results.multiple_testing.hyperparameter_trials, kind: 'count' },
              { label: 'Inner fits', value: data.campaign_results.multiple_testing.inner_fits, kind: 'count' },
              { label: 'Outer fits', value: data.campaign_results.multiple_testing.outer_evaluations, kind: 'count' },
              { label: 'Eligible candidates', value: data.campaign_results.candidate_eligibility.count, kind: 'count' },
            ]} />
            <Prose>
              {data.campaign_results.candidate_eligibility.status}. Probability of backtest overfitting on the
              selected families&apos; out-of-sample returns:{' '}
              {fmt(data.campaign_results.multiple_testing.pbo_selected_family_returns?.pbo, 3)}. Ensemble:{' '}
              {data.campaign_results.ensemble.status}{data.campaign_results.ensemble.reason ? ` — ${data.campaign_results.ensemble.reason}` : ''}.
            </Prose>
          </Panel>
          <Panel title="Prediction diversity" subtitle="Rank correlation between models' predictions on the same rows" flush>
            <DataTable columns={diversityColumns} rows={diversityRows} rowKey={(row) => row.model} density="compact" filterPlaceholder="Filter prediction families" />
          </Panel>
        </>
      ) : null}

      <Panel title="Outer-fold evidence" subtitle="Rank IC on every outer fold, with no best seed picked" flush={grid.rows.length > 0}>
        {grid.rows.length ? (
          <DataTable columns={gridColumns} rows={grid.rows} rowKey={(row) => row.model} density="compact" filterPlaceholder="Filter models" limit={0} />
        ) : (
          <p className="sys-empty">No outer evaluations are published yet. The declared models stay listed, and no result is invented.</p>
        )}
      </Panel>

      {outer.length ? (
        <Panel title="Outer-fold trials" subtitle="Each trial's rank IC, HAC t-statistic and train − validation gap" flush>
          <DataTable columns={trialColumns} rows={outer} rowKey={(row) => row.trial_id} density="compact" filterPlaceholder="Filter trials" />
        </Panel>
      ) : null}

      <Panel
        title="Failed and invalid trials"
        subtitle={data.retained_noncomplete_trials.length
          ? `${data.retained_noncomplete_trials.length} kept on the record, grouped by reason`
          : 'Kept on the record, never dropped'}
        flush={setAsideGroups.length > 0}
      >
        {setAsideGroups.length ? (
          <div className="sys-scroll-x">
            <table className="sys-table sys-table--compact">
              <thead>
                <tr>
                  <th scope="col">Reason</th>
                  <th scope="col">State</th>
                  <th scope="col" className="num">Trials</th>
                  <th scope="col">Models</th>
                  <th scope="col">Outer fold</th>
                  <th scope="col">Method commit</th>
                </tr>
              </thead>
              <tbody>
                {setAsideGroups.map((group) => (
                  <tr key={group.key}>
                    <td><span className="sys-note">{group.reason ? <Said text={group.reason} /> : 'No reason recorded'}</span></td>
                    <td><Status state={group.status === 'FAILED' ? 'blocked' : 'unknown'} label={group.status} /></td>
                    <td className="num">{group.trials}</td>
                    <td title={group.models.map(modelName).join(', ')}>
                      {group.models.length === 1 ? modelName(group.models[0]) : `${group.models.length} models`}
                    </td>
                    <td><span className="sys-num">{[...group.folds].sort((x, y) => x - y).join(', ')}</span></td>
                    <td><span className="sys-mono">{group.commits.join(', ')}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="sys-empty">No trial has failed or been invalidated. Any that do will stay listed here.</p>
        )}
      </Panel>
    </>
  )
}

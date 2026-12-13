'use client'

import { yesNo } from '@/lib/format'
import { useEffect, useMemo, useState } from 'react'

import { DataTable, type DataColumn } from '@/components/system/DataTable'
import { Panel, Prose, StateBlock, Status, Strip } from '@/components/system'
import { plainWords } from '@/components/system/state-meaning'
import { StripSkeleton, TableSkeleton } from '@/components/system/composition'
import { readerError } from '@/lib/failure'
import { readResource } from '@/lib/resource'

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

/** Long text in a registry cell stays on one line; the full text is its title. */
const CLIP = { display: 'block', maxWidth: '60ch', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const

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
    { key: 'family', header: 'Family', text: (row) => row.family, render: (row) => plainWords(row.family) },
    { key: 'model', header: 'Model', text: (row) => row.model_name, render: (row) => row.model_name },
    { key: 'route', header: 'Compute', text: (row) => row.route, render: (row) => <span className="sys-meta">{plainWords(row.route)}</span> },
    { key: 'space', header: 'Declared configs', sort: (row) => row.configurations.length, text: (row) => String(row.configurations.length), render: (row) => row.configurations.length },
    { key: 'state', header: 'State', text: (row) => row.status, render: (row) => <Status state={row.status === 'READY' ? 'experimental' : 'blocked'} label={row.status} /> },
    { key: 'reason', header: 'Reason', text: (row) => row.reason, render: (row) => <span className="sys-meta">{row.reason}</span> },
  ], [])

  const outer = data?.completed_trials.filter((trial) => trial.phase === 'OUTER_EVALUATION') ?? []
  const trialColumns: DataColumn<TrialRow>[] = useMemo(() => [
    { key: 'model', header: 'Model', text: (row) => row.model_name, render: (row) => <span className="sys-mono">{row.model_name}</span> },
    { key: 'fold', header: 'Outer fold', sort: (row) => row.outer_fold, text: (row) => String(row.outer_fold), render: (row) => row.outer_fold },
    { key: 'ic', header: 'Rank IC', sort: (row) => row.metrics.mean_rank_ic ?? null, text: (row) => fmt(row.metrics.mean_rank_ic), render: (row) => <span className="sys-num">{fmt(row.metrics.mean_rank_ic)}</span> },
    { key: 't', header: 'HAC t', sort: (row) => row.metrics.hac_t_stat ?? null, text: (row) => fmt(row.metrics.hac_t_stat, 2), render: (row) => <span className="sys-num">{fmt(row.metrics.hac_t_stat, 2)}</span> },
    { key: 'gap', header: 'Train − validation IC', sort: (row) => row.metrics.train_validation_ic_gap ?? null, text: (row) => fmt(row.metrics.train_validation_ic_gap), render: (row) => <span className="sys-num">{fmt(row.metrics.train_validation_ic_gap)}</span> },
    { key: 'runtime', header: 'Runtime', sort: (row) => row.runtime.wall_seconds ?? null, text: (row) => fmt(row.runtime.wall_seconds, 1), render: (row) => <span className="sys-meta">{fmt(row.runtime.wall_seconds, 1)} s</span> },
    { key: 'status', header: 'Research state', text: () => 'Exploratory', render: () => <Status state="experimental" label="Exploratory" /> },
  ], [])

  const retainedColumns: DataColumn<RetainedTrialRow>[] = useMemo(() => [
    { key: 'model', header: 'Model', text: (row) => row.model_name, render: (row) => <span className="sys-mono">{row.model_name}</span> },
    { key: 'phase', header: 'Phase', text: (row) => row.phase, render: (row) => <span className="sys-meta">{plainWords(row.phase)}</span> },
    { key: 'fold', header: 'Fold', sort: (row) => row.outer_fold, text: (row) => String(row.outer_fold), render: (row) => row.outer_fold },
    { key: 'state', header: 'State', text: (row) => row.status, render: (row) => <Status state={row.status === 'FAILED' ? 'blocked' : 'unknown'} label={row.status} /> },
    {
      key: 'reason', header: 'Retained reason', text: (row) => row.error ?? '',
      // One line per trial: a long error is clipped here and read in full on hover.
      render: (row) => <span className="sys-meta" style={CLIP} title={row.error || undefined}>{row.error || 'No reason recorded'}</span>,
    },
    { key: 'commit', header: 'Method commit', text: (row) => row.git_commit, render: (row) => <span className="sys-mono">{row.git_commit.slice(0, 8)}</span> },
  ], [])

  const modelCards = Object.values(data?.campaign_results?.models ?? {})
  const cardColumns: DataColumn<ModelCard>[] = useMemo(() => [
    { key: 'model', header: 'Model', text: (row) => row.model, render: (row) => <span className="sys-mono">{row.model}</span> },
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
    { key: 'model', header: 'Model', text: (row) => row.model, render: (row) => <span className="sys-mono">{row.model}</span> },
    ...diversityModels.map((model) => ({
      key: model, header: model, sort: (row: { values: Record<string, number> }) => row.values[model] ?? null,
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
        { label: 'Declared families', value: data.declared_families.length, kind: 'count' },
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
          Exploratory only. Hyperparameters are selected inside each outer training window;
          outer validation is evaluated once. There is no winner score and no automatic promotion.
        </Prose>
        <Prose>
          Smoke outcome: {data.smoke_outcome.positive_outer_rank_ic} positive and{' '}
          {data.smoke_outcome.negative_outer_rank_ic} negative outer Rank IC observations across{' '}
          {data.smoke_outcome.outer_evaluations} model families. Candidate eligible:{' '}
          {yesNo(data.smoke_outcome.candidate_eligible)}. {data.smoke_outcome.reason}
        </Prose>
        <Prose size="fine">
          Campaign <span className="sys-mono">{data.campaign_id}</span> · dataset{' '}
          <span className="sys-mono">{data.dataset.dataset_id}</span> · <span className="sys-mono">{data.dataset.feature_set_id}</span>{' '}
          · {plainWords(data.dataset.integrity_status)}.
          Revenue-affected feature sets: {data.dataset.revenue_affected_feature_sets}. Final holdout touched: {yesNo(data.holdout.touched)}.
          <span className="sys-mono"> EXP-012</span>: {plainWords(data.exp012.status)}.
        </Prose>
      </Panel>

      <Panel title="Declared models" subtitle={`${data.declared_families.length} families, blocked ones included`} flush>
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
              {data.campaign_results.candidate_eligibility.status}. PBO on selected-family OOS return series:{' '}
              {fmt(data.campaign_results.multiple_testing.pbo_selected_family_returns?.pbo, 3)}. Ensemble:{' '}
              {data.campaign_results.ensemble.status}{data.campaign_results.ensemble.reason ? ` — ${data.campaign_results.ensemble.reason}` : ''}.
            </Prose>
          </Panel>
          <Panel title="Prediction diversity" subtitle="Rank correlation between models' predictions on the same rows" flush>
            <DataTable columns={diversityColumns} rows={diversityRows} rowKey={(row) => row.model} density="compact" filterPlaceholder="Filter prediction families" />
          </Panel>
        </>
      ) : (
        <Panel title="Model cards" state="unknown">
          <p className="sys-empty">
            Cross-family comparison waits for all eight outer folds. The partial folds are kept below.
          </p>
        </Panel>
      )}

      <Panel title="Outer-fold evidence" subtitle="Every outer fold, with no best-seed selection" flush={outer.length > 0}>
        {outer.length ? (
          <DataTable columns={trialColumns} rows={outer} rowKey={(row) => row.trial_id} density="compact" filterPlaceholder="Filter trial evidence" />
        ) : (
          <p className="sys-empty">No outer evaluations are published yet. The declared models stay listed, and no result is invented.</p>
        )}
      </Panel>

      <Panel title="Failed and invalid trials" subtitle="Kept on the record, never dropped" flush={data.retained_noncomplete_trials.length > 0}>
        {data.retained_noncomplete_trials.length ? (
          <DataTable columns={retainedColumns} rows={data.retained_noncomplete_trials} rowKey={(row) => row.trial_id} density="compact" filterPlaceholder="Filter retained trial evidence" />
        ) : (
          <p className="sys-empty">No trial has failed or been invalidated. Any that do will stay listed here.</p>
        )}
      </Panel>
    </>
  )
}

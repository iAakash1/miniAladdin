/**
 * Names and choices for the provenance page, kept out of the component so they
 * can be tested without rendering it.
 */
import { plainWords } from '@/components/system/state-meaning'
import type { Kind } from '@/lib/quantity'
import { researchLabel } from '@/lib/researchLabels'

export type GateValue = number | boolean | string | null

export interface RegistryEntry {
  model_id: string
  label: string
  version?: string
  status?: string
  dataset_version?: string
  eligible_for?: string[]
  candidate_thresholds_not_met?: Record<string, GateValue>
  thresholds_not_met?: Record<string, GateValue>
  git_commit?: string
  fingerprint?: string
  training_start?: string
  training_end?: string
  created_at?: string
}

const STAGES: Record<string, string> = {
  source: 'Source data',
  point_in_time_returns: 'Point-in-time returns',
  features: 'Features',
  universe: 'Universe',
  model: 'Model',
  backtest: 'Backtest',
  attribution: 'Factor attribution',
}

export function stageName(id: string): string {
  return STAGES[id] ?? plainWords(id)
}

const KINDS: Record<string, string> = {
  OBSERVED: 'Observed',
  DERIVED: 'Derived',
  MODEL_PREDICTED: 'Model output',
}

export function kindLabel(kind: string): string {
  return KINDS[kind] ?? plainWords(kind)
}

/**
 * The registry entry behind the chain on screen.
 *
 * One model can be registered several times against one target, once per
 * version. The chain is built from the latest study, so the entry to read is
 * the newest version trained on the same dataset. Without that match the
 * first entry in the list was used, which was a retired version 1.0 whose
 * gates said nothing about the model being traced.
 */
export function pickEntry(
  entries: RegistryEntry[],
  model: string,
  label: string,
  datasetVersion?: string | null,
): RegistryEntry | null {
  const mine = entries.filter((e) => e.model_id === model && e.label === label)
  if (!mine.length) return null
  const same = datasetVersion ? mine.filter((e) => e.dataset_version === datasetVersion) : []
  const pool = same.length ? same : mine
  return [...pool].sort((a, b) => (b.version ?? '').localeCompare(a.version ?? '', 'en', { numeric: true }))[0]
}

/**
 * The bar each gate has to clear. These are the numbers in
 * CANDIDATE_THRESHOLDS and PRODUCTION_THRESHOLDS in
 * src/quant/models/registry.py; tests/quant/test_dashboard_gate_bars.py fails
 * if the two drift apart.
 */
export const GATE_BARS: Record<string, string> = {
  ic_t_stat: '|t| ≥ 2',
  net_sharpe: '≥ 0',
  gross_sharpe: '≥ 0',
  beat_best_baseline: 'Yes',
  holdout_ic_t_stat: '|t| ≥ 2',
  holdout_net_sharpe: '≥ 0',
  beats_best_baseline: 'Yes',
  sign_matches_validation: 'Yes',
  cost_share_of_gross: '≤ 0.75',
  deflated_sharpe_probability: '≥ 0.95',
}

const GATE_KINDS: Record<string, Kind> = {
  ic_t_stat: 'tstat',
  holdout_ic_t_stat: 'tstat',
  net_sharpe: 'sharpe',
  gross_sharpe: 'sharpe',
  holdout_net_sharpe: 'sharpe',
  cost_share_of_gross: 'share',
  deflated_sharpe_probability: 'probability',
}

export interface Gate {
  id: string
  name: string
  /** Validation gates decide a candidate; holdout gates decide production. */
  on: 'Validation' | 'Holdout'
  value: number | boolean | null
  /** A number or a yes/no was recorded. Anything else is a gap in the record. */
  measured: boolean
  bar: string | null
  kind: Kind
  /** The registry stores |t| for these, so the figure carries no sign. */
  absolute: boolean
}

export function gatesOf(entry: RegistryEntry): Gate[] {
  const read = (record: Record<string, GateValue> | undefined, on: Gate['on']): Gate[] =>
    Object.entries(record ?? {}).map(([id, v]) => {
      const measured = typeof v === 'number' || typeof v === 'boolean'
      return {
        id,
        name: researchLabel(id),
        on,
        value: measured ? v : null,
        measured,
        bar: GATE_BARS[id] ?? null,
        kind: GATE_KINDS[id] ?? 'ratio',
        absolute: (GATE_BARS[id] ?? '').startsWith('|'),
      }
    })
  const all = [
    ...read(entry.candidate_thresholds_not_met, 'Validation'),
    ...read(entry.thresholds_not_met, 'Holdout'),
  ]
  // A measured miss is the finding; a gate nobody measured is a gap. The miss
  // goes first so it is not buried under the gaps.
  return [...all.filter((g) => g.measured), ...all.filter((g) => !g.measured)]
}

/** What each status in eligible_for lets the next promotion step do. */
const ELIGIBLE: Record<string, string> = {
  validated: 'can be marked validated',
  production_candidate: 'can be made a production candidate',
  production: 'can be promoted to production',
}

export function eligibleText(statuses: string[] | undefined): string | null {
  if (!statuses?.length) return null
  return statuses.map((s) => ELIGIBLE[s] ?? `can move to ${s.replace(/_/g, ' ')}`).join(', ')
}

/** Evidence counts as recorded only when it holds something. */
export function recorded(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0
  if (typeof value === 'object' && value !== null) return Object.keys(value).length > 0
  return value !== null && value !== undefined && value !== ''
}

/* ── evidence fields ────────────────────────────────────────────────────── */

const FIELDS: Record<string, string> = {
  dataset_id: 'Dataset',
  rows: 'Rows',
  partitions: 'Partitions',
  point_in_time_status: 'Point in time',
  survivorship_status: 'Survivorship',
  retrieved_at: 'Retrieved',
  module: 'Code',
  guards: 'Leakage checks',
  checks: 'Checks',
  check: 'Check',
  passed: 'Passed',
  failed: 'Failed',
  total: 'Total',
  size: 'Size',
  snapshots: 'Snapshots',
  unique_members: 'Unique members',
  ever_exited: 'Members that left',
  mean_entries_per_rebalance: 'New members per rebalance',
  point_in_time: 'Point in time',
  coverage_classes: 'Coverage',
  walk_forward: 'Walk-forward plan',
  scheme: 'Scheme',
  folds: 'Folds',
  fold_count: 'Folds',
  index: 'Fold',
  train: 'Training',
  purge_end: 'Purge ends',
  validation: 'Validation',
  holdout: 'Holdout',
  label_horizon_sessions: 'Label horizon (sessions)',
  embargo_sessions: 'Embargo (sessions)',
  gap_sessions: 'Gap (sessions)',
  train_sessions: 'Training (sessions)',
  validation_sessions: 'Validation (sessions)',
  explanation: 'Feature importance',
  values: 'Importance by feature',
  seed: 'Seed',
  dependency_versions: 'Dependency versions',
  numpy: 'NumPy',
  pandas: 'pandas',
  pyarrow: 'PyArrow',
  sklearn: 'scikit-learn',
  scipy: 'SciPy',
  python: 'Python',
  quantiles: 'Quantiles',
  long_short: 'Long and short',
  capital: 'Capital',
  rebalance_step_sessions: 'Rebalance every (sessions)',
  min_names: 'Fewest names',
  execution_lag_periods: 'Execution lag (periods)',
  execution_lag_note: 'Execution lag',
  costs: 'Costs',
  impact_coefficient: 'Impact coefficient',
  impact_law: 'Impact law',
  execution: 'Execution',
  spread_source: 'Spread source',
  observations: 'Observations',
  alpha_per_period: 'Alpha per period',
  alpha_annualised: 'Alpha, annualised',
  alpha_t_stat: 'Alpha t-stat',
  alpha_significant: 'Alpha significant',
  betas: 'Loading',
  beta_t_stats: 't-stat',
  r_squared: 'R²',
  residual_volatility: 'Residual volatility',
  periods_per_year: 'Periods per year',
  newey_west_lags: 'Newey-West lags',
  factors_used: 'Factors',
  mkt_rf: 'Market',
  smb: 'Size (SMB)',
  hml: 'Value (HML)',
  rmw: 'Profitability (RMW)',
  cma: 'Investment (CMA)',
  mom: 'Momentum',
}

export function fieldLabel(key: string): string {
  return FIELDS[key] ?? researchLabel(key)
}

/** Values under these keys are words from a closed set, not identifiers. */
export const WORD_VALUES = new Set([
  'role', 'point_in_time_status', 'survivorship_status', 'kind', 'scheme', 'check', 'coverage_classes',
])

/** Factor and column ids under these keys read better by name. */
export const NAMED_VALUES = new Set(['factors_used'])

export interface Field {
  key: string
  label: string
  /** The paired key when two fields are the ends of one range. */
  end?: string
}

/**
 * Field order for a record, with the two ends of a range joined into one row:
 * train_start and train_end become "Training", min_date and max_date "Dates".
 */
export function planFields(keys: string[]): Field[] {
  const has = new Set(keys)
  const used = new Set<string>()
  const out: Field[] = []
  const pairOf = (k: string): { start: string; end: string; label: string } | null => {
    if (k === 'min_date' || k === 'max_date') return { start: 'min_date', end: 'max_date', label: 'Dates' }
    if (k === 'start' || k === 'end') return { start: 'start', end: 'end', label: 'Period' }
    const m = k.match(/^(.*)_(start|end)$/)
    if (m) return { start: `${m[1]}_start`, end: `${m[1]}_end`, label: fieldLabel(m[1]) }
    return null
  }
  for (const k of keys) {
    if (used.has(k)) continue
    const pair = pairOf(k)
    if (pair && has.has(pair.start) && has.has(pair.end)) {
      used.add(pair.start)
      used.add(pair.end)
      out.push({ key: pair.start, label: pair.label, end: pair.end })
      continue
    }
    used.add(k)
    out.push({ key: k, label: fieldLabel(k) })
  }
  return out
}

/** Columns for a list of records: the keys more than half of them carry. */
export function columnsOf(rows: Record<string, unknown>[]): Field[] {
  const seen = new Map<string, number>()
  for (const row of rows) for (const k of Object.keys(row)) seen.set(k, (seen.get(k) ?? 0) + 1)
  return planFields([...seen].filter(([, n]) => n * 2 > rows.length).map(([k]) => k))
}

/**
 * Decimals a figure needs, up to a cap: 0.1 needs one, 0.0025 four. Figures
 * of one or more keep at most two. A column uses the most any of its figures
 * needs, so its decimals line up.
 */
export function tidyDigits(value: number): number {
  if (Number.isInteger(value)) return 0
  const cap = Math.abs(value) >= 1 ? 2 : 4
  let digits = 0
  while (digits < cap && Number(value.toFixed(digits)) !== Number(value.toFixed(cap))) digits += 1
  return digits
}

export function columnDigits(values: unknown[]): number | undefined {
  const figures = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  if (!figures.length || figures.every(Number.isInteger)) return undefined
  return Math.max(...figures.map(tidyDigits))
}

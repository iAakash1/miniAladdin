/**
 * Plain names for the research programme's own labels: measures, gates, cost
 * rows, covariance estimators and portfolio methods.
 *
 * Model ids, target ids and feature ids are not here on purpose. Those are the
 * exact names the registry stores a run under, and changing their spelling on
 * screen would leave a reader unable to find the run. Callers keep the original
 * id on hover for the same reason.
 */
import { plainWords } from '@/components/system/state-meaning'

/** Risk and evaluation measures, as Risk, the handbook and the inspectors name them. */
export const MEASURE_LABELS: Record<string, string> = {
  volatility: 'Volatility',
  downside_deviation: 'Downside deviation',
  mean_absolute_deviation: 'Mean absolute deviation',
  gini_dispersion: 'Gini mean difference',
  semi_variance: 'Semi-variance',
  var_historical_95: 'VaR 95 (historical)',
  var_parametric_95: 'VaR 95 (parametric)',
  cvar_historical_95: 'CVaR 95',
  entropic_var_95: 'EVaR 95',
  var_historical_99: 'VaR 99',
  cvar_historical_99: 'CVaR 99',
  worst_realization: 'Worst realization',
  max_drawdown: 'Maximum drawdown',
  average_drawdown: 'Average drawdown',
  ulcer_index: 'Ulcer index',
  drawdown_at_risk_95: 'Drawdown at risk 95',
  conditional_drawdown_at_risk_95: 'Conditional DaR 95',
  entropic_drawdown_risk_95: 'Entropic DaR 95',
  sharpe: 'Sharpe',
  sortino: 'Sortino',
  calmar: 'Calmar',
  ulcer_performance_index: 'Ulcer performance index',
  omega: 'Omega',
  annualised_turnover: 'Annualised turnover',
  capm_alpha: 'CAPM alpha',
  information_ratio: 'Information ratio',
  mean_ic: 'Mean IC',
  pbo: 'Probability of backtest overfitting',
  tracking_error: 'Tracking error',
  train_ic_gap: 'Training IC gap',
}

const LABELS: Record<string, string> = {
  ...MEASURE_LABELS,
  // gates
  alpha_credible: 'Alpha is credible',
  beat_best_baseline: 'Beats the best baseline',
  beats_best_baseline: 'Beats the best baseline',
  cost_share_of_gross: 'Cost share of gross',
  deflated_sharpe: 'Deflated Sharpe',
  deflated_sharpe_probability: 'Deflated Sharpe probability',
  gross_sharpe: 'Gross Sharpe',
  holdout_ic_t_stat: 'Holdout IC t-stat',
  holdout_net_sharpe: 'Holdout net Sharpe',
  ic_t_stat: 'IC t-stat',
  net_sharpe: 'Net Sharpe',
  // costs
  capital_usd: 'Capital (USD)',
  commission_bps: 'Commission (bps)',
  half_spread_bps: 'Half spread (bps)',
  slippage_bps: 'Slippage (bps)',
  total_bps: 'Total, against the value traded',
  traded_notional: 'Value traded',
  // allocation
  effective_names: 'Effective names',
  max_weight: 'Largest weight',
  // estimators and methods
  empirical_complete_case: 'Empirical, complete rows',
  ledoit_wolf: 'Ledoit-Wolf',
  mean_variance: 'Mean-variance',
  min_cvar_heuristic: 'Minimum CVaR (heuristic)',
}

export function researchLabel(id: string): string {
  return LABELS[id] ?? plainWords(id)
}

/**
 * The engine opens a reason with its state in capitals: "VOID — invalidated by
 * …". On screen the state is a word, not a shout: "Void: invalidated by …".
 */
export function plainHead(text: string): string {
  return text.replace(
    /^([A-Z][A-Z ]*[A-Z])\s*[—–-]\s*/,
    (_, head: string) => `${head.charAt(0)}${head.slice(1).toLowerCase()}: `,
  )
}

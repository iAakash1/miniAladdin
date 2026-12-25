'use client'

/**
 * The hosted EXP-006 research model, and inference against it. It is not a
 * production model: promotion is blocked and the registry holds none.
 *
 * This is the part of the product most likely to be misread, so it is built
 * around three refusals.
 *
 * **It never renders a prediction without its status.** EXPERIMENTAL and
 * BLOCKED sit next to the number rather than in a footnote, and the units line
 * says the output is a cross-sectional rank — not a return, not a price, not
 * advice.
 *
 * **It never implies a live signal.** The feature snapshot is frozen and dated,
 * and its as-of date is rendered beside the prediction. A stale vector shown
 * without its date is indistinguishable from a live one.
 *
 * **It degrades rather than disappears.** The inference service is on a free
 * plan and will cold-start and time out. When it does, this renders the reason
 * and nothing else on the page is affected — the evidence is the product, and
 * the model is an annotation on it.
 */

import { useCallback, useEffect, useState } from 'react'

import { Panel, Prose, StateBlock, Status, Strip, Value } from '@/components/system'
import { plainWords } from '@/components/system/state-meaning'
import { readerError } from '@/lib/failure'
import { targetName } from '@/lib/text'
import { quantFetch } from '@/lib/quantApi'

interface DeployedModelInfo {
  status?: string
  registry_key?: string
  model_id?: string
  model_version?: string
  experiment_id?: string
  target?: string
  horizon_sessions?: number
  feature_count?: number
  training_cutoff?: string
  research_status?: string
  promotion_status?: string
  prediction_units?: string
  dataset_content_hash?: string
  artifact_sha256?: string
  promotion_blocked_by?: {
    gate?: string; required?: string; observed?: number | null; detail?: string
  }
  specification_metrics?: {
    mean_ic?: number; ic_t_stat?: number; gross_sharpe?: number; net_sharpe?: number
    alpha_t_stat?: number
    annualised_turnover?: number; half_spread_bps?: number; cumulative_trials?: number
    caveat?: string; source?: string
  }
  fit_scope?: { rows?: number; start?: string; end?: string; note?: string }
}

interface InferenceStatus {
  configured: boolean
  health?: {
    status?: string; model_loaded?: boolean; detail?: string; remedy?: string; error?: string
  }
  model?: DeployedModelInfo
}

interface Prediction {
  status: string
  detail?: string
  remedy?: string
  predictions?: Array<{
    symbol: string; prediction: number | null
    features_supplied: number; features_expected: number
  }>
  feature_as_of?: string
  prediction_units?: string
  model_id?: string
  experiment_id?: string
  research_status?: string
  promotion_status?: string
  not_covered?: string[]
}

export default function DeployedModel() {
  const [status, setStatus] = useState<InferenceStatus | null>(null)
  const [ticker, setTicker] = useState('AAPL')
  const [result, setResult] = useState<Prediction | null>(null)
  const [busy, setBusy] = useState(false)
  // Each status read probes the service afresh, so asking again is the retry.
  const [check, setCheck] = useState(0)
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    let live = true
    setChecking(true)
    ;(async () => {
      try {
        const r = await quantFetch<InferenceStatus>('/api/quant/inference/status')
        if (live) setStatus(r.ok ? r.data : { configured: false })
      } catch {
        if (live) setStatus({ configured: false })
      } finally {
        if (live) setChecking(false)
      }
    })()
    return () => { live = false }
  }, [check])

  const run = useCallback(async () => {
    const symbol = ticker.trim().toUpperCase()
    if (!symbol) return
    setBusy(true)
    try {
      const r = await quantFetch<Prediction>(
        `/api/quant/inference/predict/${encodeURIComponent(symbol)}`,
      )
      setResult(r.ok ? r.data : { status: 'unavailable', detail: r.message, remedy: r.remedy })
    } finally {
      setBusy(false)
    }
  }, [ticker])

  const model = status?.model
  const live = Boolean(status?.configured && status?.health?.model_loaded)
  const waking = status?.health?.status === 'waking'
  // A timeout is a service still starting; a refused connection may be one
  // that is not running at all, so it is not promised to wake.
  const starting = waking && (status?.health?.error ?? '').startsWith('no response within')
  const spec = model?.specification_metrics

  return (
    <>
      <Panel
        title="Research model"
        subtitle={<span className="sys-mono">{model?.registry_key ?? 'gradient_boosting@4.0:fwd_rank_21'}</span>}
        state="experimental"
        badge={`Promotion ${(model?.promotion_status ?? 'blocked').toLowerCase()}`}
        badgeTone="fail"
        actions={<Status state={live ? 'live' : 'unavailable'} label={live ? 'Service ready' : 'Service unavailable'} />}
      >
        {spec ? (
          <>
            <Strip metrics={[
              { label: 'IC', value: spec.mean_ic, kind: 'ic' },
              { label: 'IC t-stat', value: spec.ic_t_stat, kind: 'tstat' },
              { label: 'Gross Sharpe', value: spec.gross_sharpe, kind: 'sharpe' },
              { label: 'Net Sharpe', value: spec.net_sharpe, kind: 'sharpe', tone: true },
              { label: 'Alpha t-stat', value: spec.alpha_t_stat, kind: 'tstat' },
              { label: 'Turnover', value: spec.annualised_turnover, kind: 'multiple' },
              { label: 'Trials', value: spec.cumulative_trials, kind: 'count' },
            ]} />
            <Prose size="tight" caution>
              {spec.caveat
                ?? 'These metrics describe the specification measured across walk-forward fits, not a fresh evaluation of this fitted artifact.'}
            </Prose>
          </>
        ) : null}

        {model?.promotion_blocked_by ? (
          <div style={{ marginTop: 'var(--d-3)' }}>
            <StateBlock
              state="blocked"
              title={`Blocked — ${model.promotion_blocked_by.gate ?? 'a promotion gate'}`}
              detail={model.promotion_blocked_by.detail}
            >
              <Prose size="tight">
                Observed <Value value={model.promotion_blocked_by.observed} kind="sharpe" />,
                required {model.promotion_blocked_by.required}.
              </Prose>
            </StateBlock>
          </div>
        ) : null}

        <Strip spaced={Boolean(spec || model?.promotion_blocked_by)} metrics={[
          { label: 'Experiment', value: model?.experiment_id ?? 'EXP-006' },
          { label: 'Target', value: targetName(model?.target ?? 'fwd_rank_21'), title: model?.target ?? 'fwd_rank_21' },
          { label: 'Horizon', value: model?.horizon_sessions ?? 21, kind: 'sessions' },
          { label: 'Features', value: model?.feature_count ?? 27, kind: 'count' },
          { label: 'Training cutoff', value: model?.training_cutoff ?? null },
          { label: 'Dataset hash', value: model?.dataset_content_hash ? model.dataset_content_hash.slice(0, 16) : null },
        ]} />
      </Panel>

      <Panel
        title="Inference"
        subtitle="Research only"
        state={live ? 'experimental' : 'unavailable'}
      >
        {!live ? (
          <StateBlock
            state="unavailable"
            title={starting ? 'The model service is starting' : waking ? 'The model service could not be reached' : 'No prediction is produced'}
            detail={starting ? 'It sleeps when nobody has used it for a while and usually answers within a minute.' : waking ? 'It may be starting, or it may not be running. Check again shortly.' : status?.health?.error ? `${readerError(status.health.error)}.` : `${readerError(status?.health?.detail ?? 'The inference service is not configured')}.`}
          >
            <Prose size="tight">
              The research evidence elsewhere on this page is read from local
              artifacts and is unaffected by this.
            </Prose>
            {waking ? (
              <div>
                <button type="button" className="sys-btn" onClick={() => setCheck((n) => n + 1)} disabled={checking} aria-busy={checking}>
                  {checking ? 'Checking…' : 'Check again'}
                </button>
              </div>
            ) : null}
          </StateBlock>
        ) : (
          <>
            <div className="sys-run">
              <label htmlFor="mi-ticker" className="sys-label">Ticker</label>
              <input
                id="mi-ticker"
                className="sys-input sys-mono"
                value={ticker}
                maxLength={10}
                onChange={(e) => setTicker(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void run() }}
                aria-label="Ticker symbol"
              />
              <button type="button" className="sys-btn" onClick={() => void run()} disabled={busy}>
                {busy ? 'Scoring…' : 'Predict'}
              </button>
            </div>

            {result?.status === 'ok' && result.predictions?.length ? (
              <>
                {result.predictions.map((p) => (
                  <div key={p.symbol} style={{ marginTop: 'var(--d-3)' }}>
                    <Strip metrics={[
                      { label: `Predicted rank, ${p.symbol}`, value: p.prediction, kind: 'score' },
                      { label: 'Model', value: `${result.model_id ?? '—'}@4.0` },
                      { label: 'Experiment', value: result.experiment_id ?? null },
                      { label: 'Features as of', value: result.feature_as_of ?? null },
                      { label: 'Features supplied', value: `${p.features_supplied}/${p.features_expected}` },
                      { label: 'Status', value: result.research_status ? plainWords(result.research_status) : null },
                      { label: 'Promotion', value: result.promotion_status ? plainWords(result.promotion_status) : null },
                    ]} />
                  </div>
                ))}
                <Prose size="tight" caution>
                  <strong>This is not a buy or sell signal.</strong> The output is a
                  rank relative to the other 249 names in the universe over a
                  21-session horizon, from −1 (lowest) to 1 (highest) — not a return, not a price target, not
                  investment advice. It comes from a model whose net Sharpe is
                  negative at the assumed cost and which the registry refuses to
                  promote. Features are a frozen snapshot dated{' '}
                  {result.feature_as_of ?? 'an unstated date'}, not live market data.
                </Prose>
              </>
            ) : result ? (
              <StateBlock
                state="unavailable"
                title="No prediction produced"
                detail={result.detail}
              >
                {result.not_covered?.length ? (
                  <Prose size="tight">
                    Not in the snapshot universe: {result.not_covered.join(', ')}. The
                    universe is the top 250 US names by trailing dollar volume on the
                    snapshot date.
                  </Prose>
                ) : null}
              </StateBlock>
            ) : (
              <Prose size="tight">
                Enter a ticker from the top-250 universe to score it against the
                hosted research model.
              </Prose>
            )}
          </>
        )}
      </Panel>
    </>
  )
}

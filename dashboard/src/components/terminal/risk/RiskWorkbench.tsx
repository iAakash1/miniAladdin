/**
 * Risk workbench.
 *
 * Risk was reachable only from inside the portfolio page, which makes it look
 * like a property of a particular book rather than the question it actually is.
 * It gets its own workspace here.
 *
 * The grouping is the point. Measures are shown beside the ones that answer the
 * same question with different assumptions, so the reader can see the spread
 * between them rather than picking whichever single number is at hand:
 *
 *   VaR  <=  CVaR  <=  EVaR      a quantile, its tail average, and its bound
 *   MaxDD, AvgDD, Ulcer, EDaR    depth, typical depth, path, and tail of path
 *   sigma, downside, MAD, Gini   dispersion under four different assumptions
 *
 * Every value carries the unit the engine declares. Nothing is re-derived here;
 * a workspace that recomputes a metric is a second implementation waiting to
 * disagree with the first.
 */
'use client'

import { useEffect, useState } from 'react'

import Link from 'next/link'

import { Grid, Panel, StateBlock, Status, Value } from '@/components/system'
import { BarRows } from '@/components/system/charts'
import { ObjectHeader, StripSkeleton, TableSkeleton } from '@/components/system/composition'
import EngineText from '@/components/system/EngineText'
import { readerError } from '@/lib/failure'
import { readResource } from '@/lib/resource'
import { MEASURE_LABELS, plainHead, researchLabel } from '@/lib/researchLabels'
import { capitalised, modelName, targetName } from '@/lib/text'

interface Metric {
  value: number | null
  method: string
  observations: number
  caveat: string | null
  methodology?: {
    unit?: string
    annualisation?: string
    frequency?: string
    periods_per_year?: number
    inputs?: string[]
  }
}

interface RiskReport {
  metrics: Record<string, Metric>
  distribution?: Record<string, unknown>
  drawdown_profile?: Record<string, unknown>
  note?: string | null
}

interface PortfolioPayload {
  status: string
  as_of?: string
  method?: string
  model_id?: string
  target?: string
  risk?: RiskReport
  risk_contributions_unavailable?: string | null
  weights?: { symbol: string; weight: number; side: string; risk_share: number | null }[]
}

/** Groups follow the question each family answers, not the source module. */
const GROUPS: { title: string; note: string; keys: string[] }[] = [
  {
    title: 'Dispersion',
    note: 'Four answers to "how much does it move", under four different assumptions about shape.',
    keys: [
      'volatility',
      'downside_deviation',
      'mean_absolute_deviation',
      'gini_dispersion',
      'semi_variance',
    ],
  },
  {
    title: 'Tail',
    note: 'A quantile, the average beyond it, and the tightest bound above that. They are ordered by construction: VaR ≤ CVaR ≤ EVaR.',
    keys: [
      'var_historical_95',
      'var_parametric_95',
      'cvar_historical_95',
      'entropic_var_95',
      'var_historical_99',
      'cvar_historical_99',
      'worst_realization',
    ],
  },
  {
    title: 'Drawdown',
    note: 'Depth alone cannot separate a brief plunge from a long grind to the same trough. The path measures do.',
    keys: [
      'max_drawdown',
      'average_drawdown',
      'ulcer_index',
      'drawdown_at_risk_95',
      'conditional_drawdown_at_risk_95',
      'entropic_drawdown_risk_95',
    ],
  },
  {
    title: 'Risk-adjusted',
    note: 'Each divides return by a different notion of risk, so they disagree — and the disagreement is the information.',
    keys: [
      'sharpe',
      'sortino',
      'calmar',
      'ulcer_performance_index',
      'omega',
    ],
  },
]

const ACRONYM: Record<string, string> = { rms: 'RMS', var: 'VaR', cvar: 'CVaR', evar: 'EVaR', dar: 'DaR' }

/** The engine's method id in words: `below_threshold_rms(threshold=0.0)` reads
    "below threshold RMS (threshold 0.0)". The id itself stays in the tooltip. */
function methodWords(id: string): string {
  return id
    .replace(/\(([^)]*)\)/g, (_, args: string) => ` (${args.replace(/=/g, ' ').replace(/,\s*/g, ', ')})`)
    .split('_').join(' ')
    .replace(/\b[a-z]+\b/g, (w) => ACRONYM[w] ?? w)
}

/** Measures named after people, which keep their capital mid-sentence. */
const PROPER = new Set(['sharpe', 'sortino', 'calmar', 'omega'])

/** The engine writes a suppression reason as "NOT APPLICABLE — why sharpe…";
    the page says it in sentence case, with each measure by its name. */
function plainReason(text: string): string {
  return plainHead(text)
    .replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)*\b/g, (w) => (w.includes('_') || PROPER.has(w)) && MEASURE_LABELS[w] ? MEASURE_LABELS[w] : w)
}

/**
 * Unreported measures that share a reason, said once. The engine writes the
 * same sentence for each measure with only its name changed ("Sharpe
 * presupposes a return series…"), so measures whose sentences match once
 * their own name is set aside share one row, and the name becomes "Each".
 */
export function reasonGroups(suppressed: [string, Metric][]): { labels: string[]; reason: string }[] {
  const groups = new Map<string, string[]>()
  for (const [key, m] of suppressed) {
    const label = MEASURE_LABELS[key] ?? methodWords(key)
    const reason = m.caveat ? plainReason(m.caveat) : methodWords(m.method)
    const template = reason.split(label).join('\u0000')
    groups.set(template, [...(groups.get(template) ?? []), label])
  }
  return [...groups].map(([template, labels]) => ({
    labels,
    reason: template.split('\u0000').join(labels.length > 1 ? 'Each' : labels[0]),
  }))
}

/** Ratios of return to risk can be negative, so they carry a sign; a
 *  drawdown is coloured but not signed; every other measure is a size. */
const RATIOS = new Set(['sharpe', 'sortino', 'calmar', 'ulcer_performance_index', 'omega'])
function kindFor(key: string): 'ratio' | 'drawdown' | 'magnitude' {
  if (RATIOS.has(key)) return 'ratio'
  if (key === 'max_drawdown' || key === 'average_drawdown') return 'drawdown'
  return 'magnitude'
}

function unitFor(m: Metric | undefined): string | undefined {
  const u = m?.methodology?.unit
  if (!u) return undefined
  if (u === 'annualised_volatility') return 'ann.'
  if (u === 'ratio') return undefined
  return undefined
}

/**
 * The handbook key for a reported metric.
 *
 * The report names a measure at a confidence level (`var_historical_95`) while
 * the methodology table keys the same entry without it. Mapping here rather
 * than guessing keeps the link honest: a measure with no handbook entry gets no
 * link instead of one that lands on nothing.
 */
const HANDBOOK_KEY: Record<string, string> = {
  var_historical_95: 'var_historical_95',
  var_historical_99: 'var_historical_99',
  var_parametric_95: 'var_parametric_95',
  cvar_historical_95: 'cvar_historical_95',
  cvar_historical_99: 'cvar_historical_99',
  entropic_var_95: 'entropic_var_95',
  entropic_drawdown_risk_95: 'entropic_drawdown_risk_95',
  drawdown_at_risk_95: 'drawdown_at_risk_95',
  conditional_drawdown_at_risk_95: 'conditional_drawdown_at_risk_95',
  volatility: 'volatility',
  downside_deviation: 'downside_deviation',
  mean_absolute_deviation: 'mean_absolute_deviation',
  gini_dispersion: 'gini_dispersion',
  semi_variance: 'semi_variance',
  max_drawdown: 'max_drawdown',
  average_drawdown: 'average_drawdown',
  ulcer_index: 'ulcer_index',
  ulcer_performance_index: 'ulcer_performance_index',
  sharpe: 'sharpe',
  sortino: 'sortino',
  calmar: 'calmar',
  omega: 'omega',
  worst_realization: 'worst_realization',
}

function MetricTable({ keys, metrics }: { keys: string[]; metrics: Record<string, Metric> }) {
  /* Four columns — measure, value, method, observations — inside panels that
     sit two to a row. The method column carries the longest text, and it is
     the column this product will not drop: a figure without its method is the
     thing every other surface here goes out of its way to avoid. So it is
     written in words and cut to one line, and under about 800px the table
     scrolls rather than wrap. */
  return (
    <div className="sys-scroll-x">
    <table className="sys-table">
      <thead>
        <tr>
          <th scope="col" style={{ minWidth: 150 }}>Measure</th>
          <th scope="col" className="num">Value</th>
          <th scope="col">Method</th>
          <th scope="col" className="num">Obs</th>
        </tr>
      </thead>
      <tbody>
        {keys.map((key) => {
          const label = researchLabel(key)
          const m = metrics[key]
          if (!m) {
            return (
              <tr key={key}>
                <td>{label}</td>
                <td className="num"><span className="sys-null">—</span></td>
                <td><Status state="unavailable" label="not reported" /></td>
                <td className="num"><span className="sys-null">—</span></td>
              </tr>
            )
          }
          const meth = m.methodology
          const title = [
            meth?.unit ? `unit: ${meth.unit}` : null,
            meth?.annualisation ? `annualisation: ${meth.annualisation}` : null,
            meth?.frequency ? `frequency: ${meth.frequency}` : null,
            m.caveat,
          ].filter(Boolean).join(' · ')
          const handbook = HANDBOOK_KEY[key]
          return (
            <tr key={key}>
              <td>
                {handbook ? (
                  <Link
                    href={`/terminal/handbook?measure=${encodeURIComponent(handbook)}`}
                    style={{ color: 'inherit' }}
                    title="How this is computed, and what makes it fail"
                  >
                    {label}
                  </Link>
                ) : label}
              </td>
              <td className="num">
                {/* Every measure here has a handbook entry, so every figure on
                    this page opens into its method and failure conditions. */}
                <Value
                  value={m.value}
                  kind={kindFor(key)}
                  digits={4}
                  unit={unitFor(m)}
                  measure={handbook}
                  inspect={{
                    measure: handbook,
                    label,
                    display: '',
                    unit: meth?.unit,
                    method: m.method,
                    status: 'recorded',
                    note: m.caveat ?? undefined,
                  }}
                  title={title || undefined}
                />
              </td>
              <td>
                {/* A measure that was not reported says so here and gives its
                    reason once, in Not reported below, rather than repeating
                    the same paragraph on every row it applies to. */}
                {m.value === null ? (
                  <span className="sys-meta sys-note" title={m.caveat ? plainReason(m.caveat) : undefined}>
                    <Status state="unavailable" label="Not reported" />{' '}
                    <EngineText text={methodWords(m.method)} />
                  </span>
                ) : (
                  <span className="sys-meta sys-meta--strong sys-note">
                    <EngineText text={`${methodWords(m.method)}${m.caveat ? `. ${capitalised(plainReason(m.caveat))}` : ''}`} />
                  </span>
                )}
              </td>
              <td className="num"><Value value={m.observations} kind="count" /></td>
            </tr>
          )
        })}
      </tbody>
    </table>
    </div>
  )
}

export default function RiskWorkbench() {
  const [data, setData] = useState<PortfolioPayload | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    readResource<PortfolioPayload>('/api/quant/portfolio', 'artifact')
      .then((d) => { if (alive) setData(d) })
      .catch((e: Error) => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [])

  if (error) {
    return (
      <Panel title="Risk" state="unavailable">
        <StateBlock
          state="unavailable"
          title="No risk report is available"
          detail={`${readerError(error)}. Nothing is shown in its place — a report that could not be computed is not a report of zero risk.`}
        />
      </Panel>
    )
  }
  if (!data) {
    return (
      <>
        <StripSkeleton items={7} />
        <Grid>
          {['Dispersion', 'Tail', 'Drawdown', 'Risk-adjusted'].map((g) => (
            <Panel key={g} title={g} state="waking" flush><TableSkeleton rows={5} columns={4} /></Panel>
          ))}
        </Grid>
      </>
    )
  }

  const metrics = data.risk?.metrics ?? {}
  const suppressed = Object.entries(metrics).filter(([, m]) => m.value === null)

  return (
    <>
      <ObjectHeader
        glyph="R"
        name="Risk"
        kind={data.model_id ? [modelName(data.model_id), data.target ? targetName(data.target) : null].filter(Boolean).join(' · ') : 'research book'}
        state={data.risk_contributions_unavailable ? 'blocked' : 'recorded'}
        detail={data.as_of ? `As of ${data.as_of}` : undefined}
        facts={[
          { label: 'Volatility', value: metrics.volatility?.value ?? null, digits: 3, unit: 'ann.', title: 'Annualised standard deviation of the book return series' , kind: 'volatility', method: 'volatility' },
          { label: 'CVaR 95', value: metrics.cvar_historical_95?.value ?? null, digits: 4, title: 'Mean loss beyond the empirical 95% quantile' , kind: 'magnitude', method: 'cvar_historical_95' },
          { label: 'EVaR 95', value: metrics.entropic_var_95?.value ?? null, digits: 4, title: 'Entropic bound; at or above CVaR by construction' , kind: 'magnitude', method: 'entropic_var_95' },
          { label: 'Max DD', value: metrics.max_drawdown?.value ?? null, digits: 3, tone: true, title: 'Worst peak-to-trough decline on the wealth path' , kind: 'drawdown', method: 'max_drawdown' },
          { label: 'Sharpe', value: metrics.sharpe?.value ?? null, digits: 2, signed: true, tone: true, title: 'Excess return per unit of volatility' , kind: 'sharpe', method: 'sharpe' },
          { label: 'Measures', value: Object.keys(metrics).length, digits: 0 , kind: 'count'},
        ]}
        actions={
          <>
            <Link href="/terminal/book" className="sys-btn">Book</Link>
            <Link href="/terminal/covariance" className="sys-btn">Covariance</Link>
            <Link href="/terminal/performance" className="sys-btn">Performance</Link>
          </>
        }
      />

      {data.risk_contributions_unavailable ? (
        <Panel title="Risk decomposition" state="unavailable">
          <StateBlock
            state="unavailable"
            title="Contributions cannot be computed for this book"
            detail={data.risk_contributions_unavailable}
          />
        </Panel>
      ) : null}

      <Grid variant="wide">
        <Panel title="The tail, three ways" subtitle="Ordered by construction">
          <BarRows
            unit="loss magnitude"
            kind="magnitude"
            plain
            rows={[
              { label: 'VaR 95', value: metrics.var_historical_95?.value ?? null, note: 'the empirical quantile', method: 'var_historical_95' },
              { label: 'CVaR 95', value: metrics.cvar_historical_95?.value ?? null, note: 'the average beyond it', method: 'cvar_historical_95' },
              { label: 'EVaR 95', value: metrics.entropic_var_95?.value ?? null, note: 'the tightest bound above that', method: 'entropic_var_95' },
              { label: 'Worst', value: metrics.worst_realization?.value ?? null, note: 'the single worst observed period', method: 'worst_realization' },
            ]}
          />
          <p className="sys-caption">
            The first three rise by construction, so the gap between them is the
            information: a wide spread means the tail is heavier than a quantile
            alone can express.
          </p>
        </Panel>

        <Panel title="Drawdown, four ways" subtitle="Depth against path">
          <BarRows
            unit="loss magnitude"
            kind="magnitude"
            plain
            rows={[
              { label: 'Max DD', value: Math.abs(metrics.max_drawdown?.value ?? Number.NaN) || null, note: 'the deepest single decline', method: 'max_drawdown' },
              { label: 'Average DD', value: Math.abs(metrics.average_drawdown?.value ?? Number.NaN) || null, note: 'mean of the path, zeros included' },
              { label: 'Ulcer', value: metrics.ulcer_index?.value ?? null, note: 'root mean square of the path' },
              { label: 'CDaR 95', value: metrics.conditional_drawdown_at_risk_95?.value ?? null, note: 'mean beyond the 95th percentile' },
              { label: 'EDaR 95', value: metrics.entropic_drawdown_risk_95?.value ?? null, note: 'entropic bound on the path' },
            ]}
          />
          <p className="sys-caption">
            A large gap between maximum and average drawdown says one decline
            dominates; a small gap says the book is underwater most of the time.
          </p>
        </Panel>

        {GROUPS.map((g) => (
          <Panel key={g.title} title={g.title} flush>
            <p className="sys-panel-lede">{g.note}</p>
            <MetricTable keys={g.keys} metrics={metrics} />
            {/* The engine's note on method sits under the table of tails,
                where historical and parametric figures stand side by side. */}
            {g.title === 'Tail' && data.risk?.note ? <p className="wl-note"><EngineText text={data.risk.note} /></p> : null}
          </Panel>
        ))}
      </Grid>

      {suppressed.length ? (
        <Panel title="Not reported" subtitle={`${suppressed.length} ${suppressed.length === 1 ? 'measure' : 'measures'}`} flush>
          <p className="sys-panel-lede">
            These were suppressed rather than computed. A measure that presupposes
            a return scale is not applied to a series in rank units, and a measure
            with too few observations reports nothing rather than a number its
            sample cannot support.
          </p>
          <table className="sys-table">
            <thead><tr><th scope="col" style={{ minWidth: 150 }}>Measures</th><th scope="col">Reason</th></tr></thead>
            <tbody>
              {reasonGroups(suppressed).map(({ labels, reason }) => (
                <tr key={labels.join('|')}>
                  <td>{labels.join(', ')}</td>
                  <td className="sys-meta sys-meta--strong sys-note"><EngineText text={reason} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      ) : null}
    </>
  )
}

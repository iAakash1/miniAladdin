/**
 * Quantile spread curve.
 *
 * The most dangerous chart in the product, and the reason its labelling is
 * heavier than anything else here: it looks exactly like an equity curve and
 * is not one. `fwd_rank_21` is a cross-sectional rank in [-1, 1], so this
 * accumulates rank spread additively. Reading 11.30 as "up 1,130%" is the
 * mistake the surface exists to prevent — compounding a rank once produced a
 * +6,553% curve in this repository's own history.
 *
 * So the unit is stated on the axis, in the header, on every summary figure and
 * in a standing note, and the word "return" appears nowhere near it.
 */
'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'

import { BarRows, DrawdownChart, Histogram, TimeSeries } from '@/components/system/charts'
import { Grid, Panel, Prose, Section, StateBlock, Value } from '@/components/system'
import { ChartSkeleton, ObjectHeader, StripSkeleton } from '@/components/system/composition'
import EngineText from '@/components/system/EngineText'
import { AvailabilityPanel, isAvailable } from '@/components/system/Availability'
import { readResource } from '@/lib/resource'
import { curveView, type SeriesAnswer } from '@/lib/research/series'
import { researchLabel } from '@/lib/researchLabels'
import { modelName, targetName } from '@/lib/text'

interface Period {
  date: string
  gross_period: number
  net_period: number
  turnover: number
  cost: number
  gross_cumulative: number
  net_cumulative: number
  names: number
  net_drawdown: number
  gross_drawdown: number
}

interface Curve {
  status?: string
  experiment_id?: string
  model_id?: string
  target?: string
  periods?: Period[]
  summary?: Record<string, number>
  units?: string
  assumptions?: Record<string, unknown>
  detail?: string
  message?: string | null
  reason?: string | null
  remedy?: string | null
}

type Window = '1y' | '3y' | 'all'

export default function SpreadCurve({ experiment, model }: { experiment: string; model: string }) {
  const [curve, setCurve] = useState<Curve | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [window_, setWindow] = useState<Window>('all')
  const [showGross, setShowGross] = useState(true)

  useEffect(() => {
    let alive = true
    readResource<SeriesAnswer<object, Curve>>(`/api/quant/experiments/${encodeURIComponent(experiment)}/series/${encodeURIComponent(model)}`, 'artifact')
      .then((d) => { if (alive) setCurve(curveView(d) as Curve) })
      .catch((e: Error) => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [experiment, model])

  const periods = useMemo(() => {
    const all = curve?.periods ?? []
    if (window_ === 'all' || !all.length) return all
    // The series is one observation per rebalance, not per session, so a
    // window is counted in observations rather than assumed to be daily.
    const perYear = 52
    const take = window_ === '1y' ? perYear : perYear * 3
    return all.slice(-take)
  }, [curve, window_])

  // Cost as a share of the gross earned so far, walked forward. A single
  // total hides whether friction is eating a stable fraction or a growing one.
  const costShare = useMemo(() => {
    // Built by folding rather than by mutating accumulators, so the memo has no
    // state that could survive a render and drift.
    return periods.reduce<{ points: { x: string; y: number | null }[]; gross: number; cost: number }>(
      (acc, p) => {
        const gross = acc.gross + p.gross_period
        const cost = acc.cost + p.cost
        // Undefined until cumulative gross turns positive: a share of a loss is
        // not a cost share, it is the same sign error the backtest summary had.
        acc.points.push({ x: p.date, y: gross > 1e-9 ? cost / gross : null })
        return { points: acc.points, gross, cost }
      },
      { points: [], gross: 0, cost: 0 },
    ).points
  }, [periods])

  // Dispersion over one rebalance year, so a quiet stretch and a violent one
  // are distinguishable on a curve that only shows their sum.
  const rollingDispersion = useMemo(() => {
    const w = 52
    if (periods.length < w) return []
    return periods.map((p, i) => {
      if (i + 1 < w) return { x: p.date, y: null }
      const slice = periods.slice(i + 1 - w, i + 1).map((q) => q.net_period)
      const mean = slice.reduce((s, v) => s + v, 0) / w
      const variance = slice.reduce((s, v) => s + (v - mean) ** 2, 0) / (w - 1)
      return { x: p.date, y: Math.sqrt(variance) }
    })
  }, [periods])

  const byYear = useMemo(() => {
    const map = periods.reduce<Map<string, number>>((acc, p) => {
      const y = p.date.slice(0, 4)
      acc.set(y, (acc.get(y) ?? 0) + p.net_period)
      return acc
    }, new Map())
    return [...map.entries()].sort()
  }, [periods])

  if (error) {
    // A genuine transport fault. Distinguished from the far more common case
    // below, where the backend answered perfectly well and the answer was
    // that nothing was stored.
    return (
      <AvailabilityPanel
        title="Spread curve"
        payload={{
          status: 'DEPENDENCY_UNAVAILABLE',
          message: 'The research service did not answer for this series.',
          reason: 'REQUEST_FAILED',
          detail: { error },
        }}
      />
    )
  }
  // The backend now says *why* rather than returning a status code. An
  // experiment whose predictions artifact was never shipped to this
  // deployment is not a failure, and it used to render as "Request failed:
  // 404" — which sends a reader looking for a bug that is not there.
  if (curve && !isAvailable(curve)) {
    return (
      <AvailabilityPanel
        title="Spread curve"
        payload={{
          status: curve.status,
          message: curve.message,
          reason: curve.reason,
          remedy: curve.remedy,
          detail: {
            experiment: curve.experiment_id ?? experiment,
            model: curve.model_id ?? model,
            ...(curve.detail ? { note: curve.detail } : {}),
          },
        }}
      />
    )
  }
  if (!curve) {
    return (
      <>
        <StripSkeleton />
        <Panel title="Cumulative spread" state="waking"><ChartSkeleton height={230} /></Panel>
      </>
    )
  }
  if (!periods.length) {
    return <Panel title="Spread curve" state="unavailable"><StateBlock state="unavailable" title="No series is recorded" detail={curve.detail} /></Panel>
  }

  const s = curve.summary ?? {}
  const unit = curve.units ?? 'rank points'

  const cumulative = [
    { name: 'net', points: periods.map((p) => ({ x: p.date, y: p.net_cumulative })), color: 'var(--ink)' },
    ...(showGross
      ? [{ name: 'gross', points: periods.map((p) => ({ x: p.date, y: p.gross_cumulative })), color: 'var(--ink-faint)', dashed: true }]
      : []),
  ]

  return (
    <>
      <ObjectHeader
        subject={[curve.model_id ? modelName(curve.model_id) : null, curve.target ? targetName(curve.target) : null].filter(Boolean).join(' · ') || 'Quantile spread in rank points'}
        state="experimental"
        detail={curve.model_id || curve.target ? 'Quantile spread in rank points' : undefined}
        facts={[
          { label: 'Periods', value: s.periods ?? null, digits: 0, kind: 'count' },
          { label: 'Gross cumulative', value: s.gross_cumulative ?? null, digits: 2, unit: 'rp', signed: true },
          { label: 'Net cumulative', value: s.net_cumulative ?? null, digits: 2, unit: 'rp', signed: true, tone: true },
          { label: 'Cost paid', value: s.total_cost ?? null, digits: 3, unit: 'rp', kind: 'magnitude' },
          { label: 'Turnover', value: s.mean_turnover ?? null, digits: 3, kind: 'multiple', method: 'annualised_turnover', title: 'One-way. Costs are charged on the round-trip figure, which is twice this.' },
          { label: 'Max DD', value: s.net_max_drawdown_rank_points ?? null, digits: 2, unit: 'rp', tone: true, kind: 'drawdown', method: 'max_drawdown' },
        ]}
        actions={
          <>
            <Link href={curve.experiment_id ? `/terminal/experiments?id=${encodeURIComponent(curve.experiment_id)}` : '/terminal/experiments'} className="sys-btn">Experiment</Link>
            <Link href="/terminal/evidence" className="sys-btn">Evidence</Link>
            <Link href="/terminal/risk" className="sys-btn">Risk</Link>
          </>
        }
      />

      {/* The unit warning is a panel, not a footnote, and the first thing
          under the header: this chart looks like an equity curve and is not. */}
      <Panel title="This is not an equity curve" state="experimental">
        <Prose tone="strong">
          <EngineText text={String(curve.assumptions?.not_a_return_series ?? '')} />
        </Prose>
      </Panel>

      <Panel
        title="Cumulative spread"
        subtitle="Net of costs, rank points accumulated per rebalance"
        actions={
          <div style={{ display: 'flex', gap: 'var(--d-2)', alignItems: 'center' }}>
            <div className="sys-seg">
              {(['1y', '3y', 'all'] as Window[]).map((w) => (
                <button key={w} className="sys-btn" aria-pressed={window_ === w} onClick={() => setWindow(w)}>{w}</button>
              ))}
            </div>
            <button className="sys-btn" aria-pressed={showGross} onClick={() => setShowGross((v) => !v)}>Gross</button>
          </div>
        }
      >
        <TimeSeries
          series={cumulative}
          unit={unit}
          method="additive accumulation of the top-minus-bottom quantile rank spread"
          zeroLine
          height={230}
        />
      </Panel>

      <Grid>
        <Panel title="Drawdown" subtitle="On the net spread path">
          <DrawdownChart
            points={periods.map((p) => ({ x: p.date, y: p.net_drawdown }))}
            title=""
            unit="rank points, from peak"
            method="peak_to_trough on the cumulative net spread"
          />
        </Panel>

        <Panel title="Per-period spread">
          <Histogram
            values={periods.map((p) => p.net_period)}
            unit={unit}
            title=""
            marks={[{ at: 0, label: '0', color: 'var(--rule-focus)' }]}
          />
        </Panel>

        <Panel title="Turnover">
          <TimeSeries
            series={[{ name: 'turnover', points: periods.map((p) => ({ x: p.date, y: p.turnover })), color: 'var(--ink-muted)' }]}
            unit="one-way, per rebalance"
            method="sum|dw| / 2"
            height={150}
          />
        </Panel>

        <Panel title="Cost">
          <TimeSeries
            series={[{ name: 'cost', points: periods.map((p) => ({ x: p.date, y: p.cost })), color: 'var(--e-neg)' }]}
            unit="rank points per rebalance"
            height={150}
          />
        </Panel>
      </Grid>

      <Grid>
        <Panel title="Cost share of gross" subtitle="Cumulative, walked forward">
          <TimeSeries
            series={[{ name: 'cost share', points: costShare, color: 'var(--e-neg)' }]}
            unit="cumulative cost over cumulative gross"
            method="both accumulated additively in rank points"
            height={160}
          />
          <p className="sys-caption">
            A single total hides whether friction is eating a stable fraction of
            the edge or a growing one. It is undefined wherever cumulative gross
            has not yet turned positive, and it is left blank there rather than
            plotted against a negative denominator.
          </p>
        </Panel>

        <Panel title="Rolling dispersion" subtitle="52 rebalances">
          {rollingDispersion.length ? (
            <>
              <TimeSeries
                series={[{ name: 'dispersion', points: rollingDispersion, color: 'var(--ink)' }]}
                unit="standard deviation of the per-period spread"
                height={160}
              />
              <p className="sys-caption">
                A cumulative curve shows the sum and not the ride. Two stretches
                reaching the same level through very different volatility look
                identical above and are separated here.
              </p>
            </>
          ) : (
            <StateBlock state="unavailable" title="Too few periods for a rolling window" detail="Fewer than 52 rebalances are recorded, so no window is drawn." />
          )}
        </Panel>

        <Panel title="By year" subtitle="Net spread accumulated per calendar year">
          <BarRows
            unit="rank points"
            rows={byYear.map(([year, value]) => ({ label: year, value }))}
          />
          <p className="sys-caption">
            The first and last years are usually partial. They are shown as
            recorded rather than annualised, since scaling a partial year to a
            full one invents observations that were never made.
          </p>
        </Panel>
      </Grid>

      <Panel title="Assumptions" state="recorded">
        <div style={{ display: 'grid', gap: 'var(--d-4)', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.4fr)' }}>
          <Section title="Execution">
            <table className="sys-table sys-table--compact">
              <tbody>
                {Object.entries(curve.assumptions ?? {})
                  .filter(([k, v]) => k !== 'not_a_return_series' && (typeof v === 'number' || typeof v === 'string'))
                  .map(([k, v]) => (
                    <tr key={k}>
                      <td style={{ width: '48%' }} title={k}>{researchLabel(k)}</td>
                      <td className="num" style={{ textAlign: 'left', whiteSpace: 'normal' }}>
                        {typeof v === 'number' ? <Value value={v} digits={2} /> : <span className="sys-meta sys-meta--strong"><EngineText text={String(v)} /></span>}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </Section>
          <Section title="What this curve is for">
            <Prose>
              Whether the signal separates the top quantile from the bottom, and
              whether that separation survives the friction of rebalancing. It is
              a diagnostic of the signal, not a statement about money.
            </Prose>
            <Prose size="tight">
              Every Sharpe, return and cost figure quoted as evidence elsewhere in
              the product comes from the artifact&apos;s costed backtest, not from
              this curve.
            </Prose>
          </Section>
        </div>
      </Panel>
    </>
  )
}

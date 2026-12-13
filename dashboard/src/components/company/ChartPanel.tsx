'use client'

import { useState } from 'react'

import PriceChart from './PriceChart'
import { RANGES, usePriceSeries, type Range } from './useCompany'
import { Panel } from '@/components/system'
import { Segmented } from '@/components/system/composition'
import { windowShortfall } from '@/lib/security'
import type { ChartSeries } from '@/lib/types'
import { sourceName } from '@/lib/sources'

/**
 * Why there is no line, in the reader's terms. Three different facts: no
 * provider answered; every provider answered and none holds sessions for the
 * window; or the chart service itself did not answer. None of them is shown
 * as a flat line, and none stops the rest of the page.
 */
export function SeriesUnavailable({ series, onRetry }: { series: ChartSeries | null; onRetry?: () => void }) {
  const status = series?.status
  const [title, detail] = status === 'empty'
    ? ['No sessions in this window', 'Every price provider answered and none holds daily closes for this window.']
    : status === 'unavailable'
      ? ['Price history unavailable', 'No price provider returned a series. Other company research remains available.']
      : ['Price history unavailable', 'The historical series could not be retrieved. Other company research remains available.']
  return (
    <div className="cw-series-na" role="status">
      <p className="sys-empty">{title}. {detail}</p>
      {onRetry && status !== 'empty' ? (
        <button type="button" className="sys-btn sys-btn--ghost" onClick={onRetry}>Retry</button>
      ) : null}
    </div>
  )
}

/**
 * Daily closes for a selectable window. Windows beyond three months are a
 * Pro feature, as the pricing page states.
 */
export default function ChartPanel({
  symbol, isPro, requestUpgrade, height = 300, title = 'Price',
}: {
  symbol: string
  isPro: boolean
  requestUpgrade: (reason?: 'limit' | 'feature') => void
  height?: number
  title?: string
}) {
  const [range, setRange] = useState<Range>('3mo')
  const { series, loading, retry } = usePriceSeries(symbol, range)
  const label = RANGES.find((r) => r.value === range)?.label ?? range
  const points = series?.points ?? []
  const shortfall = points.length
    ? windowShortfall(range, points[0]?.date, points[points.length - 1]?.date)
    : null
  const closes = points.map((p) => p.close)
  const hi = closes.length ? Math.max(...closes) : null
  const lo = closes.length ? Math.min(...closes) : null
  const locked = (value: Range) => !isPro && value !== '3mo'

  return (
    <Panel
      title={title}
      subtitle={`Daily close${series?.source ? ` · ${sourceName(series.source)}` : ''}${series?.status === 'stale' ? ' · stale' : ''}${isPro ? '' : ' · longer windows with Pro'}`}
      actions={(
        <Segmented<Range>
          label="Chart window"
          options={RANGES.map((r) => ({ value: r.value, label: r.label, title: locked(r.value) ? `${r.label} window — Pro` : `${r.label} window` }))}
          value={range}
          onChange={(next) => (locked(next) ? requestUpgrade('feature') : setRange(next))}
        />
      )}
      flush
    >
      <div className="cw-chart__body">
        {loading ? (
          <div className="sys-skeleton" style={{ height, borderRadius: 0 }} role="status" aria-label="Loading price history" />
        ) : points.length ? (
          <PriceChart points={points} height={height} label={`${symbol} daily close, ${label}`} />
        ) : (
          <SeriesUnavailable series={series} onRetry={retry} />
        )}
      </div>
      {points.length ? (
        <footer className="sys-panel-foot">
          <span>window <b>{label}</b> · {points.length} sessions</span>
          {hi !== null && lo !== null ? <span>range <b>{lo.toFixed(2)} – {hi.toFixed(2)}</b></span> : null}
          <span>first <b>{points[0].date.slice(0, 10)}</b></span>
          {shortfall ? <span className="sys-warn">{shortfall}</span> : null}
        </footer>
      ) : null}
    </Panel>
  )
}

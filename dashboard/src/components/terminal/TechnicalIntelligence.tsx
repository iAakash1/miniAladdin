'use client'

import { Badge, Panel, type Tone } from '@/components/system'
import MetricExplainer from './MetricExplainer'
import { TECHNICAL_GLOSSARY } from '@/lib/technicalGlossary'
import { fmtPrice } from '@/lib/format'
import type { TechnicalIntelligence as TechBlock, TechRegime, TechTone } from '@/lib/types'
import { plainWords } from '@/components/system/state-meaning'

const TONE_BADGE: Record<TechTone, Tone> = {
  pos: 'pass',
  neg: 'fail',
  neutral: 'muted',
}
const TONE_CLASS: Record<TechTone, string> = { pos: 'sys-pos', neg: 'sys-neg', neutral: '' }

function RegimeCell({ title, regime }: { title: string; regime: TechRegime }) {
  return (
    <div className="ti-regime">
      <p className="sys-label">{title}</p>
      <Badge tone={TONE_BADGE[regime.tone]}>{regime.label}</Badge>
      <p className="ti-regime__note">{regime.note}</p>
    </div>
  )
}

/**
 * The deterministic technical read computed server-side from the same OHLCV
 * frame the scoring engine consumed. This component renders and explains; it
 * computes nothing. Every indicator's meaning is on its name and in the
 * "Learn more" section, so no number appears without its meaning.
 */
export default function TechnicalIntelligence({ block }: { block: TechBlock | null }) {
  if (!block) return null
  const { regimes, indicators, levels, findings } = block

  return (
    <Panel
      title="Technical indicators"
      subtitle={`${block.bars} sessions · as of ${block.as_of} · from price history, not a scoring input`}
      flush
    >
      <div className="sys-panel-body">
        {/* Regimes: the four-question summary */}
        <div className="terminal-grid-four">
          <RegimeCell title="Trend" regime={regimes.trend} />
          <RegimeCell title="Momentum" regime={regimes.momentum} />
          <RegimeCell title="Volatility" regime={regimes.volatility} />
          <RegimeCell title="Volume" regime={regimes.volume} />
        </div>

        {/* Findings: deterministic sentences, most load-bearing first */}
        <ul className="rp-findings ti-findings">
          {findings.map((finding) => (
            <li key={finding.text} data-tone={finding.tone}>{finding.text}</li>
          ))}
        </ul>

        <p className="sys-meta" title={TECHNICAL_GLOSSARY.levels.short}>
          Support {fmtPrice(levels.support)} ({levels.support_distance_pct}% below price)
          {' · '}Resistance {fmtPrice(levels.resistance)} ({levels.resistance_distance_pct}% above)
          {' · '}{levels.lookback_days}-day swing window
        </p>
      </div>

      <div className="sys-scroll-x">
        <table className="sys-table">
          <thead>
            <tr>
              <th scope="col">Indicator</th>
              <th scope="col" className="num">Reading</th>
              <th scope="col">Detail</th>
              <th scope="col">State</th>
            </tr>
          </thead>
          <tbody>
            {indicators.map((row) => {
              const entry = TECHNICAL_GLOSSARY[row.key]
              return (
                <tr key={row.key}>
                  <td className="ti-name" title={entry?.short}>{row.label}</td>
                  <td className="num">{row.value}</td>
                  <td className="ti-detail" title={row.detail}>{row.detail}</td>
                  <td className={TONE_CLASS[row.tone]}>{plainWords(row.state)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Learn more: the full explanation of every indicator, closed by default */}
      <div className="sys-panel-body ti-more">
        <details className="disclosure">
          <summary className="sys-label">Learn more about these indicators</summary>
          <div className="ti-gloss">
            {indicators.map((row) => {
              const entry = TECHNICAL_GLOSSARY[row.key]
              if (!entry) return null
              return <MetricExplainer key={row.key} entry={entry} value={row.value} valueTone={row.tone} />
            })}
            <MetricExplainer entry={TECHNICAL_GLOSSARY.levels} />
          </div>
        </details>
      </div>
    </Panel>
  )
}

'use client'

import { Panel } from '@/components/system'
import { fmtSigned } from '@/lib/format'
import MetricExplainer from './MetricExplainer'
import { STREET_GLOSSARY } from '@/lib/technicalGlossary'
import type { StreetIntelligence as StreetBlock } from '@/lib/types'

/**
 * Analyst recommendation trends, EPS-surprise history and insider sentiment:
 * deterministic readings computed server-side (Finnhub free tier via the
 * provider abstraction). Renders and explains; computes nothing.
 */
export default function StreetIntelligence({ block }: { block: StreetBlock | null }) {
  if (!block) return null
  const { recommendations: recs, surprises, insider, findings } = block

  return (
    <Panel title="Analysts and insiders" subtitle="Analyst and insider data, not a scoring input" flush>
      <div className="sys-panel-body">
        <dl className="cw-kv cw-kv--tight">
          {recs ? (
            <div>
              <dt>Analyst consensus</dt>
              <dd>
                <span className="sys-num">{recs.buy_ratio !== null ? `${Math.round(100 * recs.buy_ratio)}% buy` : '—'}</span>
                <span className="cw-kv__sub">
                  {recs.strong_buy + recs.buy} buy · {recs.hold} hold · {recs.sell + recs.strong_sell} sell ·{' '}
                  <span className={recs.trend === 'improving' ? 'sys-pos' : recs.trend === 'deteriorating' ? 'sys-neg' : undefined}>{recs.trend}</span>
                </span>
              </dd>
            </div>
          ) : null}
          {surprises ? (
            <div>
              <dt>EPS surprises</dt>
              <dd>
                <span className="sys-num">{surprises.beats}/{surprises.quarters} beats</span>
                <span className="cw-kv__sub">avg {fmtSigned(surprises.avg_surprise_pct, 2)}% vs estimates</span>
              </dd>
            </div>
          ) : null}
          {insider ? (
            <div>
              <dt>Insider sentiment</dt>
              <dd>
                <span className={insider.read === 'buying' ? 'sys-pos' : insider.read === 'selling' ? 'sys-neg' : undefined}>{insider.read}</span>
                <span className="cw-kv__sub">MSPR {fmtSigned(insider.mspr, 2)} · 6 months</span>
              </dd>
            </div>
          ) : null}
        </dl>

        {findings.length > 0 ? (
          <ul className="rp-findings ti-findings">
            {findings.map((finding) => (
              <li key={finding.text} data-tone={finding.tone}>{finding.text}</li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="sys-panel-body ti-more">
        <details className="disclosure">
          <summary className="sys-label">Learn more about these readings</summary>
          <div className="ti-gloss">
            {Object.values(STREET_GLOSSARY).map((entry) => (
              <MetricExplainer key={entry.label} entry={entry} />
            ))}
          </div>
        </details>
      </div>
    </Panel>
  )
}

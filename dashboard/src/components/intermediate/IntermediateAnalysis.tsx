'use client'

import { useEffect, useRef, useState } from 'react'

import AskOmniSignal from '@/components/beginner/AskOmniSignal'
import StockActions from '@/components/beginner/StockActions'
import EvidenceHealth from '@/components/evidence/EvidenceHealth'
import ResearchHistory from '@/components/research/ResearchHistory'
import { DecisionQualityDetail } from '@/components/research/DecisionQualityBadge'
import { FAMILY_LABEL, factorName } from '@/components/company/derive'
import AgentObservatory from '@/components/terminal/observatory/AgentObservatory'
import { Panel, Prose, StateBlock, Strip, Value } from '@/components/system'
import { plainWords } from '@/components/system/state-meaning'
import { SignalWord } from '@/components/ui/DataMarks'
import WhatIfLab from '@/components/whatif/WhatIfLab'
import { fetchAnalysis, normalizeAnalysis } from '@/lib/api'
import { signalBoundary, whyNotStronger } from '@/lib/beginner'
import type { Analysis, QuantFactor } from '@/lib/types'
import { engineVersion } from '@/lib/text'

type Load =
  | { kind: 'loading' }
  | { kind: 'error'; detail: string }
  | { kind: 'ready'; analysis: Analysis }

function topFactors(factors: QuantFactor[], direction: 'positive' | 'negative'): QuantFactor[] {
  return factors
    .filter((factor) => direction === 'positive' ? factor.contribution > 0 : factor.contribution < 0)
    .sort((a, b) => direction === 'positive'
      ? b.contribution - a.contribution
      : a.contribution - b.contribution)
    .slice(0, 5)
}

function FactorList({ factors, direction }: { factors: QuantFactor[]; direction: 'positive' | 'negative' }) {
  const rows = topFactors(factors, direction)
  if (!rows.length) {
    return <p className="sys-empty desk__empty">No measured factor contributed in this direction.</p>
  }
  return (
    <div className="sys-scroll-x">
      <table className="sys-table">
        <thead>
          <tr>
            <th scope="col">Factor</th>
            <th scope="col">Group</th>
            <th scope="col" className="num">Score</th>
            <th scope="col" className="num">Contribution</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((factor) => (
            <tr key={`${factor.family}-${factor.name}`}>
              <td>{factorName(factor.name)}</td>
              <td>{FAMILY_LABEL[factor.family] ?? factor.family}</td>
              <td className="num"><Value value={factor.score} kind="score" digits={2} /></td>
              <td className="num"><Value value={factor.contribution} kind="score" digits={3} tone /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** The same decision surface as Advanced, with research detail between plain and dense. */
export default function IntermediateAnalysis({ ticker, named = false, onAnalysis }: {
  ticker: string
  /** The page header already carries the company's name, so the strip does not repeat it. */
  named?: boolean
  /** Hands the loaded analysis to the page, so its header names the company
   *  as the full company page does. */
  onAnalysis?: (analysis: Analysis) => void
}) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' })
  // The latest callback, read when the analysis lands, so a page passing a
  // new function each render does not refetch the analysis.
  const reportAnalysis = useRef(onAnalysis)
  useEffect(() => { reportAnalysis.current = onAnalysis })

  useEffect(() => {
    let live = true
    fetchAnalysis(ticker, false)
      .then((raw) => {
        if (!live) return
        const analysis = normalizeAnalysis(raw)
        setLoad({ kind: 'ready', analysis })
        reportAnalysis.current?.(analysis)
      })
      .catch((error: Error) => { if (live) setLoad({ kind: 'error', detail: error.message }) })
    return () => { live = false }
  }, [ticker])

  // Waiting and failing are said in the panel the signal will fill.
  if (load.kind === 'loading') {
    return (
      <Panel title="Signal and risk" state="waking">
        <StateBlock state="waking" title={`Analyzing ${ticker}`} detail="Prices, fundamentals, news and the economy" />
      </Panel>
    )
  }
  if (load.kind === 'error') {
    return (
      <Panel title="Signal and risk" state="unavailable">
        <StateBlock state="unavailable" title={`${ticker} could not be analyzed`} detail={load.detail} />
      </Panel>
    )
  }

  const a = load.analysis
  const q = a.quant
  const completeness = q?.dataCompleteness ?? null
  const sources = a.provenance?.summary.sources.length ?? null
  const fresh = a.provenance
    ? a.provenance.inputs.every((input) => !input.stale && input.health === 'ok')
    : null
  const conflicts = a.seriesIntegrity?.conflict_count
    ?? (a.consensusPrice ? Number(a.consensusPrice.conflict) : null)

  return (
    <>
      {/* The page's figures, first. The header names the company once it is
          known; until then the strip does, so the name is never missing. */}
      <Strip metrics={[
        ...(named ? [] : [{ label: 'Company', value: a.companyName || ticker }]),
        { label: 'Sector', value: a.sector ?? null },
        { label: 'Price', value: a.price === null ? null : `$${a.price.toFixed(2)}` },
        { label: '5-session return', value: a.return5d === null ? null : a.return5d * 100, kind: 'percent', digits: 2, signed: true, tone: true },
        { label: '21-session return', value: a.return21d === null ? null : a.return21d * 100, kind: 'percent', digits: 2, signed: true, tone: true },
        { label: 'Volatility', value: a.volatility === null ? null : a.volatility * 100, kind: 'percent' },
      ]} />

      <Panel title="Signal and risk" subtitle={q?.modelVersion ? `Scoring engine ${engineVersion(q.modelVersion)}` : 'Production scoring engine'}>
        <p className="bg__verdict">
          <SignalWord signal={a.riskAdjusted} />
        </p>
        <Strip metrics={[
          { label: 'Overall score', value: q?.rawScore ?? null, kind: 'score', digits: 3 },
          { label: 'Confidence', value: a.engineConfidence ?? q?.confidence ?? null, kind: 'count' },
          { label: 'Risk', value: a.riskLevel ? plainWords(a.riskLevel) : null },
          { label: 'Risk score', value: q?.riskScore ?? null, kind: 'count' },
          { label: 'Data complete', value: completeness === null ? null : `${Math.round(completeness * 100)}%` },
        ]} />
        <DecisionQualityDetail quality={a.decisionQuality} />
        {a.rationale ? <Prose>{a.rationale}</Prose> : null}
      </Panel>

      <Panel title="Factor scorecard" subtitle="The components the same engine uses">
        <Strip metrics={[
          { label: 'Momentum', value: q?.momentumScore ?? null, kind: 'score', digits: 3 },
          { label: 'Fundamental', value: q?.fundamentalScore ?? null, kind: 'score', digits: 3 },
          { label: 'Quality', value: q?.qualityScore ?? null, kind: 'score', digits: 3 },
          { label: 'News', value: q?.newsScore ?? null, kind: 'score', digits: 3 },
          { label: 'Reversal', value: q?.reversalScore ?? null, kind: 'score', digits: 3 },
        ]} />
      </Panel>

      <Panel title="Strongest contributions" flush>
        <FactorList factors={q?.factors ?? []} direction="positive" />
      </Panel>
      <Panel title="Main cautions" flush>
        <FactorList factors={q?.factors ?? []} direction="negative" />
      </Panel>

      {(() => {
        const boundary = signalBoundary(q?.factors, q?.rawScore ?? null)
        const notStronger = whyNotStronger(boundary)
        if (!notStronger && !boundary?.next) return null
        return (
          <Panel title="Why not stronger">
            {notStronger ? <Prose>{notStronger}</Prose> : null}
            {boundary?.next ? (
              <Prose size="fine">
                The raw score is {boundary.score.toFixed(3)}; it would need to move{' '}
                {boundary.next.distance.toFixed(2)} points to reach the {boundary.next.verdict}{' '}
                threshold.
              </Prose>
            ) : null}
          </Panel>
        )
      })()}

      <Panel title="Valuation and analyst context">
        <Strip metrics={[
          { label: 'P / E', value: a.peRatio, kind: 'multiple' },
          { label: 'Forward P / E', value: a.forwardPe, kind: 'multiple' },
          { label: 'EPS', value: a.eps, kind: 'currency' },
          { label: 'Analyst target', value: a.analystTarget, kind: 'currency' },
          { label: 'Beta', value: a.beta, kind: 'magnitude', digits: 2 },
        ]} />
      </Panel>

      <EvidenceHealth
        ticker={ticker}
        completeness={completeness}
        sources={sources}
        fresh={fresh}
        conflicts={conflicts}
        mode="intermediate"
      />

      <ResearchHistory ticker={ticker} mode="intermediate" />

      <AgentObservatory initialSymbol={ticker} />
      <AskOmniSignal ticker={ticker} />
      <WhatIfLab ticker={ticker} />
      <StockActions symbol={ticker} mode="intermediate" />
    </>
  )
}

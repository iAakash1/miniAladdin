'use client'

/**
 * One security, explained plainly.
 *
 * Reads `/api/research/{ticker}` — the same endpoint the advanced terminal
 * calls, normalised through the same client — and renders a subset of it. The
 * verdict, confidence, risk and factor contributions shown here are byte-for-
 * byte the ones an advanced reader sees; there is no second model, no
 * beginner-specific scoring, and no adjustment of any number on the way to
 * the screen.
 *
 * The language rules are in lib/beginner.ts and they are the part most easily
 * lost: a signal is the model's rather than the reader's, confidence
 * describes evidence rather than outcome, and risk describes exposure rather
 * than a probability of loss.
 */

import { useEffect, useRef, useState } from 'react'

import { Panel, Prose, StateBlock, Strip } from '@/components/system'
import { plainWords } from '@/components/system/state-meaning'
import { SignalWord } from '@/components/ui/DataMarks'
import {
  DISCLAIMER, explainCompleteness, explainConfidence, explainRisk,
  reasons, signalBoundary, signalSentence, whatCouldChange, whyNotStronger,
} from '@/lib/beginner'
import AskOmniSignal from '@/components/beginner/AskOmniSignal'
import WhatIfLab from '@/components/whatif/WhatIfLab'
import StockActions from '@/components/beginner/StockActions'
import EvidenceHealth from '@/components/evidence/EvidenceHealth'
import ResearchHistory from '@/components/research/ResearchHistory'
import { DecisionQualityLine } from '@/components/research/DecisionQualityBadge'
import { fetchAnalysis, normalizeAnalysis } from '@/lib/api'
import type { Analysis } from '@/lib/types'

const dash = '—'

type Load =
  | { kind: 'loading' }
  | { kind: 'error'; detail: string }
  | { kind: 'ready'; analysis: Analysis }

export default function BeginnerAnalysis({ ticker, named = false, onAnalysis }: {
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
    void (async () => {
      try {
        const raw = await fetchAnalysis(ticker, false)
        if (!live) return
        const analysis = normalizeAnalysis(raw)
        setLoad({ kind: 'ready', analysis })
        reportAnalysis.current?.(analysis)
      } catch (e) {
        if (live) setLoad({ kind: 'error', detail: (e as Error).message })
      }
    })()
    return () => { live = false }
  }, [ticker])

  // Waiting and failing are said in the panel the signal will fill.
  if (load.kind === 'loading') {
    return (
      <Panel title="What OmniSignal currently thinks" state="waking">
        <StateBlock state="waking" title={`Analyzing ${ticker}`} detail="Prices, fundamentals, news and the economy" />
      </Panel>
    )
  }
  if (load.kind === 'error') {
    return (
      <Panel title="What OmniSignal currently thinks" state="unavailable">
        <StateBlock state="unavailable" title={`${ticker} could not be analyzed`} detail={load.detail} />
      </Panel>
    )
  }

  const a = load.analysis
  const quant = a.quant
  const { positive, cautious } = reasons(quant?.factors, 3)
  const changes = whatCouldChange(quant?.factors, a.riskAdjusted)
  const boundary = signalBoundary(quant?.factors, quant?.rawScore ?? null)
  const notStronger = whyNotStronger(boundary)
  const completeness = quant?.dataCompleteness ?? null
  const confidence = a.engineConfidence ?? quant?.confidence ?? null
  const riskScore = quant?.riskScore ?? null
  const sourceCount = a.provenance?.summary.sources.length ?? null
  const fresh = a.provenance
    ? a.provenance.inputs.every((input) => !input.stale && input.health === 'ok')
    : null
  const conflicts = a.seriesIntegrity?.conflict_count
    ?? (a.consensusPrice ? Number(a.consensusPrice.conflict) : null)

  return (
    <>
      {/* The page's figures, first: the ticker is the page title, so the
          strip names the company instead of repeating it. */}
      <Strip
        metrics={[
          ...(named ? [] : [{ label: 'Company', value: a.companyName || ticker }]),
          { label: 'Price', value: a.price === null ? dash : `$${a.price.toFixed(2)}` },
          // return5d arrives as a fraction; scaled once, here, because no
          // formatter in this product multiplies. Null stays null — a
          // return we could not compute is not a return of zero.
          {
            label: '5-session return',
            value: a.return5d === null ? null : a.return5d * 100,
            kind: 'percent',
            digits: 2,
            signed: true,
            tone: true,
          },
          { label: 'Sector', value: a.sector ?? dash },
        ]}
      />

      <Panel title="What OmniSignal currently thinks">
        <p className="bg__verdict">
          <SignalWord signal={a.riskAdjusted} />
        </p>
        {/* The word above is the signal; the sentence is for when there is none. */}
        {a.riskAdjusted ? null : <Prose>{signalSentence(null)}</Prose>}
        <DecisionQualityLine quality={a.decisionQuality} />
        <Prose>{DISCLAIMER}</Prose>

        <Strip
          metrics={[
            { label: 'Analysis confidence', value: confidence, kind: 'count' },
            { label: 'Risk level', value: a.riskLevel ? plainWords(a.riskLevel) : dash },
            { label: 'Risk score', value: riskScore, kind: 'count' },
            { label: 'Data coverage', value: completeness === null ? dash
              : `${Math.round(completeness * 100)}%` },
          ]}
        />
      </Panel>

      <Panel title="Confidence and risk">
        <Prose>{explainConfidence(confidence)}</Prose>
        <Prose>{explainRisk(a.riskLevel, riskScore)}</Prose>
        <Prose>{explainCompleteness(completeness)}</Prose>
      </Panel>

      <Panel title="What the model likes">
        {positive.length === 0 ? (
          <p className="sys-empty">No factor is currently contributing positively to this score.</p>
        ) : (
          <ul className="bg__reasons">
            {positive.map((r) => (
              <li key={r.key} className="bg__reason" data-tone="positive">
                <span className="bg__reason-label">{r.label}</span>
                <span className="bg__reason-detail">{r.detail}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="What makes us cautious">
        {cautious.length === 0 ? (
          <p className="sys-empty">No factor is currently contributing negatively to this score.</p>
        ) : (
          <ul className="bg__reasons">
            {cautious.map((r) => (
              <li key={r.key} className="bg__reason" data-tone="negative">
                <span className="bg__reason-label">{r.label}</span>
                <span className="bg__reason-detail">{r.detail}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {notStronger || boundary?.next ? (
        <Panel title="Why not stronger">
          {notStronger ? <Prose>{notStronger}</Prose> : null}
          {boundary?.next ? (
            <Prose size="fine">
              The score would need to move {boundary.next.distance.toFixed(2)} points
              to reach the {boundary.next.verdict} threshold.
            </Prose>
          ) : null}
        </Panel>
      ) : null}

      <Panel title="What could change it">
        <Prose>
          Derived from the factors currently carrying the conclusion. Nothing
          here predicts an event — it names what would have to move.
        </Prose>
        <ul className="bg__reasons">
          {changes.map((line) => (
            <li key={line} className="bg__reason"><span className="bg__reason-detail">{line}</span></li>
          ))}
        </ul>
      </Panel>

      {a.ai?.executiveSummary ? (
        <Panel title="In plain words" subtitle="Generated from the validated evidence">
          <Prose>{a.ai.executiveSummary}</Prose>
          <Prose>
            Written by a language model from the numbers above. It explains the
            conclusion; it does not make it — the signal, confidence and risk
            are the engine&apos;s and are attached after generation.
          </Prose>
        </Panel>
      ) : null}

      <AskOmniSignal ticker={ticker} />

      <EvidenceHealth
        ticker={ticker}
        completeness={completeness}
        sources={sourceCount}
        fresh={fresh}
        conflicts={conflicts}
        mode="beginner"
      />

      <ResearchHistory ticker={ticker} mode="beginner" />

      <WhatIfLab ticker={ticker} />

      <StockActions symbol={ticker} mode="beginner" />

      <Panel title="Where this came from">
        <Prose>
          {a.macro?.status
            ? `Macro regime: ${plainWords(a.macro.status).toLowerCase()}.`
            : 'Macro regime could not be read for this run.'}
          {' '}
          {explainCompleteness(completeness)}
        </Prose>
        {a.rationale ? <Prose>{a.rationale}</Prose> : null}
      </Panel>
    </>
  )
}

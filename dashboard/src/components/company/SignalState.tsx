'use client'

/**
 * The first block of the company page: the run's six deterministic readings
 * as one Strip, or the state of the run while there are none (building, the
 * daily limit, a failed run). What each figure rests on is its hover text;
 * the panels below show the same evidence in full.
 */

import Link from 'next/link'
import { useEffect, useState, type ReactNode } from 'react'

import type { ResearchRun } from './useCompany'
import { providerSet, verdictWord } from './derive'
import { Badge, StateBlock, type Tone } from '@/components/system'
import { StripSkeleton } from '@/components/system/composition'
import { SignalWord } from '@/components/ui/DataMarks'
import { ordinal, fmtSigned } from '@/lib/format'
import { formatMoment } from '@/lib/quantity'
import { FREE_DAILY_LIMIT } from '@/lib/usage'
import type { Analysis } from '@/lib/types'
import { sourceName } from '@/lib/sources'
import { engineVersion } from '@/lib/text'

const GRADE_TONE: Record<string, Tone> = {
  STRONG: 'pass', ACCEPTABLE: 'info', WEAK: 'warn', INSUFFICIENT: 'fail',
}

const RISK_LABEL: Record<string, string> = {
  downside_dev: 'downside deviation', tail_risk: 'tail risk', drawdown: 'drawdown state',
  vol_regime: 'volatility regime', beta: 'beta', idiosyncratic: 'idiosyncratic share',
  liquidity: 'liquidity', macro: 'macro', sector: 'sector',
}

function Item({ label, title, sub, children }: { label: string; title?: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <div className="sys-strip-item" title={title}>
      <span className="k">{label}</span>
      <span className="v">{children}</span>
      {sub ? <span className="sub">{sub}</span> : null}
    </div>
  )
}

const dash = <span className="sys-null">—</span>

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])
  return <span className="sys-num">{Math.max(0, Math.round((now - since) / 1000))}s</span>
}

/** What lies behind each reading, in the order the readings are shown. */
function reasons(a: Analysis): Array<[label: string, note: string]> {
  const q = a.quant
  const losses = [...(q?.confidenceLosses ?? [])].sort((x, y) => y.points - x.points)
  const topRisk = [...(q?.riskComponents ?? [])].sort((x, y) => y.contribution - x.contribution)[0]
  const vendors = providerSet(a)
  const cp = a.consensusPrice
  const si = a.seriesIntegrity
  const dq = a.decisionQuality

  const signalNote = q
    ? `${a.verdict !== a.riskAdjusted ? `Raw ${verdictWord(a.verdict)}, dampened` : 'Raw signal agrees'} · score ${fmtSigned(q.rawScore, 2)} · momentum gate ×${q.macroGate.toFixed(2)}`
    : 'Scorecard not returned for this run'
  // The engine's labels in running text: lower case, but its acronyms kept and
  // the Fed meeting said in words.
  const lossWords = (label: string) => label === 'FOMC caution'
    ? 'Fed meeting nearby'
    : label.replace(/^\S+/, (first) => first.toLowerCase()).replace(/\bic\b/gi, 'IC')
  const confidenceNote = losses.length
    ? losses.slice(0, 2).map((l) => `−${l.points} ${lossWords(l.component)}`).join(' · ')
    : 'No deductions recorded'
  const riskNote = topRisk
    ? `Score against its own history · largest: ${RISK_LABEL[topRisk.name] ?? topRisk.name}, ${ordinal(topRisk.percentile)} percentile${a.riskLevel ? ` · class from fixed volatility, beta, drawdown and macro thresholds` : ''}`
    : 'Risk components not returned for this run'
  const qualityNote = dq ? (dq.reasons.length ? dq.reasons.join(', ').replace(/_/g, ' ').toLowerCase() : dq.summary) : 'Not graded for this run'
  const inputsNote = `${vendors.length} provider${vendors.length === 1 ? '' : 's'} contributed${a.elapsedSeconds !== null ? ` · ${a.elapsedSeconds.toFixed(1)}s run` : ''}`
  const agreementNote = [
    si && si.providers.length > 1
      ? `History ${si.agreement_pct.toFixed(1)}% agree over ${si.shared_sessions} sessions`
      : 'Price history from one provider',
    cp?.session_excluded?.length ? `${cp.session_excluded.map((p) => sourceName(p)).join(', ')} quoted an earlier session` : null,
  ].filter(Boolean).join(' · ')

  return [
    ['Signal', signalNote],
    ['Confidence', confidenceNote],
    ['Risk', riskNote],
    ['Evidence quality', qualityNote],
    ['Inputs', inputsNote],
    ['Provider agreement', agreementNote],
  ]
}

/** The six deterministic readings of a completed run. */
export function SignalGrid({ a }: { a: Analysis }) {
  const q = a.quant
  const p = a.provenance?.summary
  const cp = a.consensusPrice
  const si = a.seriesIntegrity
  const conflicts = (a.statements?.conflicts.length ?? 0) + (a.profile?.conflicts?.length ?? 0)
    + (cp?.conflict ? 1 : 0) + (si?.conflict_count ? 1 : 0)
  const dq = a.decisionQuality
  const note = Object.fromEntries(reasons(a))

  return (
    <section className="sys-strip" aria-label="Deterministic analysis">
      <Item
        label="Signal"
        title={note.Signal}
        sub={a.verdict !== a.riskAdjusted ? `was ${verdictWord(a.verdict)} before the macro adjustment` : 'set by fixed rules'}
      >
        <SignalWord signal={verdictWord(a.riskAdjusted)} />
      </Item>

      <Item label="Confidence" title={note.Confidence} sub={a.engineConfidence !== null ? 'out of 100' : undefined}>
        {a.engineConfidence !== null
          ? <span className="sys-num">{a.engineConfidence}</span>
          : dash}
      </Item>

      <Item
        label="Risk"
        title={note.Risk}
        sub={[q ? 'out of 100' : null, a.riskLevel ? `${a.riskLevel.toLowerCase()} class` : null].filter(Boolean).join(' · ') || undefined}
      >
        {/* Two deterministic readings, not one. The score ranks today's risk
            mostly against the security's own history; the class applies fixed
            thresholds to volatility, beta, drawdown and the macro multiplier.
            A high-beta name can be calm for itself and still high class —
            unlabelled, "29 high" read as a contradiction. */}
        {q ? <span className="sys-num">{q.riskScore}</span> : dash}
      </Item>

      <Item label="Evidence quality" title={note['Evidence quality']} sub={dq ? 'trust in the figures' : undefined}>
        {dq ? <Badge tone={GRADE_TONE[dq.grade] ?? 'muted'}>{dq.grade}</Badge> : dash}
      </Item>

      <Item
        label="Inputs"
        title={note.Inputs}
        sub={p ? `${p.degraded} degraded · ${p.missing} missing` : undefined}
      >
        {p ? <><span className="sys-num">{p.ok}</span><span className="u">of {p.ok + p.degraded + p.missing} ok</span></> : dash}
      </Item>

      <Item
        label="Provider agreement"
        title={note['Provider agreement']}
        sub={conflicts
          ? <Badge tone="warn">{`${conflicts} conflict${conflicts === 1 ? '' : 's'} between sources`}</Badge>
          // A clean result only where a comparison was made: one source, or
          // none, has nothing to disagree with.
          : cp && cp.provider_count > 1 ? 'no conflicts between sources'
            : cp ? 'nothing to compare it with' : undefined}
      >
        {cp ? (
          cp.provider_count > 1
            ? <><span className="sys-num">{cp.agreeing}/{cp.provider_count}</span><span className="u">price sources agree</span></>
            : <><span className="sys-num">1</span><span className="u">price source</span></>
        ) : dash}
      </Item>
    </section>
  )
}

export default function SignalState({ run, onRetry, onUpgrade }: {
  run: ResearchRun
  onRetry: () => void
  onUpgrade: () => void
}) {
  if (run.status === 'ready') return <SignalGrid a={run.analysis} />

  if (run.status === 'waiting' || run.status === 'running') {
    return (
      <>
        <StripSkeleton items={6} />
        <p className="sys-meta" role="status" aria-live="polite">
          {run.status === 'waiting' ? 'Establishing session' : <>Building research · <Elapsed since={run.startedAt} /></>}
          {' · '}scoring, provider reconciliation, SEC retrieval and the grounded explanation run on the
          server against every configured provider, typically in 20 to 60 seconds. Price and history are already live.
        </p>
      </>
    )
  }

  if (run.status === 'limited') {
    return (
      <StateBlock
        state="blocked"
        title="Daily research limit reached"
        detail={`Free accounts run ${FREE_DAILY_LIMIT} full analyses a day. Price and history stay live; your Research log keeps every run you have already made.`}
      >
        <div className="sig-state__actions">
          <button type="button" className="sys-btn sys-btn--primary" onClick={onUpgrade}>Upgrade</button>
          <Link className="sys-btn" href="/terminal/vault">Open research log</Link>
        </div>
      </StateBlock>
    )
  }

  return (
    <StateBlock
      state="error"
      title="The research run did not complete"
      detail={`${
        run.code === 404 ? 'No provider recognized this symbol.'
          : run.code === 401 ? 'Your session ended before the run could be read; sign in again.'
            : run.code === 503 ? 'The price providers did not answer. This is an outage, not a missing symbol.'
              : 'An upstream provider or the research service failed before a result was produced.'
      } No partial signal is shown in its place.`}
    >
      <details className="sig-state__diag">
        <summary>Diagnostics</summary>
        <code>{run.code ? `HTTP ${run.code} · ` : ''}{run.message.slice(0, 240)}</code>
      </details>
      <div className="sig-state__actions">
        <button type="button" className="sys-btn" onClick={onRetry}>Retry</button>
      </div>
    </StateBlock>
  )
}

/** Where the readings come from: one quiet line under the Strip. The reasons
 *  behind them open on request, so they can be read without a mouse. */
export function SignalSource({ run }: { run: ResearchRun }) {
  const a = run.status === 'ready' ? run.analysis : null
  const computed = formatMoment(a?.provenance?.generated_at)
  return (
    <div className="sig-source">
      <p className="sys-meta">
        Set by the deterministic engine{a?.quant?.modelVersion ? ` ${engineVersion(a.quant.modelVersion)}` : ''}, not by a language model
        {a && computed !== '—' ? ` · computed ${computed}` : ''}
        {' · '}
        <Link href="/terminal/methodology" className="sys-meta sys-meta--strong">How it is computed →</Link>
      </p>
      {a ? (
        <details className="sig-why">
          <summary className="sys-meta sys-meta--strong">Reasons for each reading</summary>
          <dl>
            {reasons(a).map(([label, text]) => <div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}
          </dl>
        </details>
      ) : null}
    </div>
  )
}

'use client'

import { Fragment, useEffect, useMemo, useState } from 'react'

import { Claims, claimsFor } from '../Claims'
import { More } from '../Panels'
import { citationIndex, sourceLabel, synthesisStatus } from '../Synthesis'
import { providerSet } from '../derive'
import SeriesIntegrityPanel from '@/components/terminal/SeriesIntegrityPanel'
import DataQuality from '@/components/terminal/security/DataQuality'
import ModelValidation from '@/components/terminal/security/ModelValidation'
import { Badge, Grid, Panel, Status, type Tone } from '@/components/system'
import { Segmented } from '@/components/system/composition'
import EngineText, { engineSentence } from '@/components/system/EngineText'
import { evidenceUnit, evidenceValue, plainWords } from '@/components/system/state-meaning'
import { inputNote, sanitizeError } from '@/lib/providerHealth'
import { outcomeLabel } from '@/lib/providerRegistry'
import { quantFetch } from '@/lib/quantApi'
import type { AiEvidenceItem, Analysis, ProvenanceInput } from '@/lib/types'
import { sourceName } from '@/lib/sources'

const HEALTH_TONE: Record<string, Tone> = { ok: 'pass', degraded: 'warn', missing: 'fail' }

const STATE_TONE: Record<string, Tone> = {
  VERIFIED: 'pass', AGREED: 'pass',
  PARTIAL: 'warn', STALE: 'warn', SINGLE_SOURCE: 'info',
  CONFLICTED: 'fail', UNSUPPORTED: 'fail',
  UNAVAILABLE: 'muted',
}

function StateTag({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="sys-null">—</span>
  const v = value.toUpperCase()
  return <Badge tone={STATE_TONE[v] ?? 'muted'}>{v.replace(/_/g, ' ').toLowerCase()}</Badge>
}

/** The run's evidence in figures, for the foot of the inputs panel. */
function Summary({ a }: { a: Analysis }) {
  const p = a.provenance?.summary
  const vendors = providerSet(a)
  const q = a.quant
  const dataLoss = (q?.confidenceLosses ?? [])
    .filter((l) => /data|fresh/i.test(l.component))
    .reduce((s, l) => s + l.points, 0)
  const cells: Array<[string, string, string?]> = [
    ['evidence quality', a.decisionQuality ? a.decisionQuality.grade.toLowerCase() : '—', a.decisionQuality?.summary],
    ['inputs ok', p ? `${p.ok} of ${p.ok + p.degraded + p.missing}` : '—', p ? `${p.degraded} degraded · ${p.missing} missing` : undefined],
    ['providers', String(vendors.length), vendors.join(', ')],
    ['data completeness', q ? `${Math.round(q.dataCompleteness * 100)}%` : '—', 'Share of the engine’s factors that could be computed'],
    ['confidence lost to data', q ? `−${dataLoss} pts` : '—', 'Completeness and freshness deductions'],
    ['price sources', a.consensusPrice ? `${a.consensusPrice.agreement} agree` : '—'],
  ]
  return (
    <footer className="sys-panel-foot">
      {cells.map(([k, v, title]) => (
        <span key={k} title={title}>{k} <b>{v}</b></span>
      ))}
    </footer>
  )
}

function Inputs({ a, agents }: { a: Analysis; agents: boolean }) {
  const [open, setOpen] = useState<string | null>(null)
  const inputs: ProvenanceInput[] = a.provenance?.inputs ?? []
  return (
    <Panel
      title="Decision inputs"
      subtitle="Every input the engine used, who answered, and how well"
      actions={(
        <>
          {agents ? <More href={`/terminal/agents/${encodeURIComponent(a.ticker)}`} label="Check claim by claim" /> : null}
          <More href={`/evidence/${encodeURIComponent(a.ticker)}`} label="Open evidence inspector" />
        </>
      )}
      flush
    >
      {inputs.length ? (
      <div className="sys-scroll-x">
        <table className="sys-table ev-inputs">
          <thead>
            <tr>
              <th scope="col">Input</th>
              <th scope="col">Answered by</th>
              <th scope="col">Consulted</th>
              <th scope="col">Health</th>
              <th scope="col" className="num">Confidence</th>
              <th scope="col">Age</th>
              <th scope="col">Used for</th>
            </tr>
          </thead>
          <tbody>
            {inputs.map((i) => {
              const expanded = open === i.label
              const hasDetail = Boolean(i.contributors?.length || i.note || i.detail)
              return (
                <Fragment key={i.label}>
                  <tr data-selected={expanded}>
                    <td>
                      {hasDetail ? (
                        <button
                          type="button"
                          className="sys-focusable ev-expand"
                          aria-expanded={expanded}
                          onClick={() => setOpen(expanded ? null : i.label)}
                        >
                          <span aria-hidden>{expanded ? '−' : '+'}</span>
                          {i.label}
                        </button>
                      ) : i.label}
                    </td>
                    <td className="ev-clip" title={sourceName(i.source) ?? undefined}>{sourceName(i.source) ?? <span className="sys-null">none</span>}</td>
                    <td className="ev-dim ev-clip" title={sourceName(i.sources_consulted.join(', ')) ?? undefined}>{sourceName(i.sources_consulted.join(', ')) ?? '—'}</td>
                    <td className="ev-tags"><Badge tone={HEALTH_TONE[i.health] ?? 'muted'}>{i.health}</Badge>{i.stale ? <Status state="stale" /> : null}</td>
                    <td className="num">{i.confidence === null ? '—' : i.confidence.toFixed(2)}</td>
                    <td className="ev-dim">{i.age ?? '—'}{i.cached ? ' · cached' : ''}</td>
                    <td className="ev-dim ev-clip" title={i.used_for.join(', ')}>{i.used_for.join(', ')}</td>
                  </tr>
                  {expanded ? (
                    <tr className="ev-detail">
                      <td colSpan={7}>
                        {i.detail ? <p>{i.detail}</p> : null}
                        {i.note ? <p className="sys-warn">{inputNote(i.note)}</p> : null}
                        {i.contributors?.length ? (
                          <table className="ev-contrib">
                            <thead>
                              <tr>
                                <th scope="col">Vendor</th>
                                <th scope="col">Outcome</th>
                                <th scope="col" className="num">Latency</th>
                                <th scope="col">Reason</th>
                              </tr>
                            </thead>
                            <tbody>
                              {i.contributors.map((c) => (
                                <tr key={c.provider}>
                                  <td>{sourceName(c.provider)}</td>
                                  <td><Badge tone={c.ok ? 'pass' : c.status === 'not_entitled' ? 'warn' : 'fail'}>{outcomeLabel(c.ok ? 'ok' : c.status)}</Badge></td>
                                  <td className="num">{Math.round(c.latency_ms)} ms</td>
                                  <td className="ev-dim">{c.error ? sanitizeError(c.error) : '—'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        ) : null}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
      ) : (
        <div className="sys-panel-body"><p className="sys-empty">This run carries no provenance record.</p></div>
      )}
      <Summary a={a} />
    </Panel>
  )
}

interface ModelView {
  deployment_status: string
  message: string
  prediction: number | null
  model: string | null
  disclosure?: string
}

/** Whether any research model is serving this symbol. It is not part of the signal unless promoted. */
function ModelStatus({ symbol }: { symbol: string }) {
  const [view, setView] = useState<{ for: string; data: ModelView | null } | null>(null)
  useEffect(() => {
    let alive = true
    quantFetch<ModelView>(`/api/quant/symbol/${encodeURIComponent(symbol)}`)
      .then((r) => { if (alive) setView({ for: symbol, data: r.ok ? r.data : null }) })
      .catch(() => { if (alive) setView({ for: symbol, data: null }) })
    return () => { alive = false }
  }, [symbol])
  const v = view?.for === symbol ? view : null
  const served = v?.data?.deployment_status === 'PRODUCTION' && v.data.prediction !== null
  return (
    <Panel
      title="Model lab"
      subtitle="Research models never set this signal unless promoted through the gates"
      actions={<More href="/terminal/lab" label="Open model lab" />}
    >
      {!v ? (
        <p className="sys-empty">Reading deployment status…</p>
      ) : !v.data ? (
        <p className="sys-empty">Deployment status could not be read; nothing from the model lab is shown here.</p>
      ) : (
        <div className="cw-model">
          <Badge tone={served ? 'pass' : 'muted'}>{served ? v.data.deployment_status.toLowerCase() : 'no validated model'}</Badge>
          <p className="cw-model__msg">
            {served ? <>Serving <b className="sys-num">{v.data.prediction}</b> from {v.data.model}.</> : v.data.message}
            {v.data.disclosure ? <span className="cw-model__disc"> {v.data.disclosure}</span> : null}
          </p>
        </div>
      )}
    </Panel>
  )
}

const FILTERS = ['all', 'verified', 'partial', 'conflicted', 'stale', 'unsupported'] as const

function Ledger({ a }: { a: Analysis }) {
  const ai = a.ai
  const status = synthesisStatus(ai)
  const index = useMemo(() => citationIndex(ai), [ai])
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all')
  const evidence: AiEvidenceItem[] = ai?.evidence ?? []
  const shown = evidence.filter((e) => filter === 'all' || (e.validation ?? '').toLowerCase() === filter)
  return (
    <div id="ledger" className="ev-anchor">
    <Panel
      title="Evidence ledger"
      subtitle="The only figures the written explanation may quote"
      actions={evidence.length ? (
        <Segmented label="Filter by validation" options={FILTERS} value={filter} onChange={setFilter} />
      ) : undefined}
      flush
    >
      {evidence.length ? (
        <div className="sys-scroll-x">
          <table className="sys-table">
            <thead>
              <tr>
                <th scope="col" className="num">Ref</th>
                <th scope="col">Evidence id</th>
                <th scope="col">Source</th>
                <th scope="col" className="num">Value</th>
                <th scope="col">Observed</th>
                <th scope="col">Validation</th>
                <th scope="col">Reconciliation</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((e) => {
                const n = index.number(e.id)
                return (
                  <tr key={e.id}>
                    <td className="num">{n ?? <span className="ev-dim">·</span>}</td>
                    <td className="ev-mono">{e.id}</td>
                    <td className="ev-dim ev-src">{sourceLabel(e.source)}</td>
                    {/* A sentence the engine wrote reads as one; a headline or any
                        other quoted value keeps its publisher's spelling. */}
                    {(() => {
                      const prose = e.source === 'deterministic_engine' && typeof e.value === 'string' && /\s/.test(e.value)
                      const unit = e.unit ? ` ${evidenceUnit(e.value, e.unit)}` : ''
                      return (
                        <td className="num ev-value" title={`${prose ? engineSentence(String(e.value)) : evidenceValue(e.value)}${unit}`}>
                          {prose ? <EngineText text={String(e.value)} /> : evidenceValue(e.value)}
                          {unit}
                        </td>
                      )
                    })()}
                    {/* A date in figures; a value the engine computed in this run says so in words. */}
                    <td className={e.observed_at ? 'ev-dim ev-mono' : 'ev-dim ev-src'}>
                      {e.observed_at ? e.observed_at.slice(0, 10) : e.freshness === 'current_request' ? 'This run' : e.freshness ? plainWords(e.freshness) : '—'}
                    </td>
                    <td><StateTag value={e.validation} /></td>
                    <td><StateTag value={e.reconciliation} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="sys-panel-body">
          <p className="sys-empty">
            {status.generated
              ? 'The explanation layer returned no evidence envelope for this run.'
              : `The explanation layer did not run for this analysis (${status.reason}), so no claims were made and none are cited.`}
          </p>
        </div>
      )}
      <footer className="sys-panel-foot">
        <span>Numbered refs are the items the synthesis actually cited; unnumbered items were available but unused.</span>
      </footer>
    </Panel>
    </div>
  )
}

export default function Evidence({ analysis: a }: { analysis: Analysis }) {
  const [track, setTrack] = useState(false)
  const claims = claimsFor(a).length > 0
  const integrity = Boolean(a.seriesIntegrity && a.seriesIntegrity.providers.length > 1)
  return (
    <>
      <Inputs a={a} agents={!claims} />
      {claims || integrity ? (
        <Grid variant="wide">
          {claims ? <Claims a={a} more={{ href: `/terminal/agents/${encodeURIComponent(a.ticker)}`, label: 'Check claim by claim' }} /> : null}
          <div className="cw-stack">
            {integrity ? <SeriesIntegrityPanel integrity={a.seriesIntegrity} /> : null}
            <ModelStatus symbol={a.ticker} />
          </div>
        </Grid>
      ) : <ModelStatus symbol={a.ticker} />}
      <Ledger a={a} />
      <DataQuality symbol={a.ticker} />
      <Panel
        title="Signal track record"
        subtitle="How the deterministic signal has scored this name historically"
        actions={!track ? <button type="button" className="sys-btn sys-btn--ghost sys-btn--xs" onClick={() => setTrack(true)}>Run backtest</button> : undefined}
      >
        {!track ? (
          <p className="sys-empty">A per-name backtest replays the engine over this company&apos;s history. It runs on request because it is compute-heavy.</p>
        ) : <p className="sys-empty">The engine is replayed over this company&apos;s history; the record appears below when it is ready.</p>}
      </Panel>
      {track ? <ModelValidation ticker={a.ticker} /> : null}
    </>
  )
}

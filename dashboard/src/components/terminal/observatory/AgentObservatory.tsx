'use client'

/**
 * One analysis run, as it actually executed.
 *
 * Every value here comes from a real graph invocation: the node names, their
 * latencies, each specialist's status and missing inputs, what reconciliation
 * counted, what validation concluded, and which branch the critic took. There
 * is no synthetic pipeline animation anywhere in this component — a fake
 * progress display in a research tool is worse than none, because it teaches a
 * reader to trust a picture that is not measuring anything.
 *
 * The decision is shown inside the pipeline rather than at the end of it, at
 * the node that produces it, because the point being demonstrated is that the
 * scoring engine decides and everything downstream explains.
 */

import { useCallback, useEffect, useState } from 'react'

import { AvailabilityNote, isAvailable } from '@/components/system/Availability'
import { Panel, Prose, StateBlock, Status, Strip, Value } from '@/components/system'
import { plainWords } from '@/components/system/state-meaning'
import { readerError } from '@/lib/failure'
import { authFetch } from '@/lib/persistence'
import { sourceName } from '@/lib/sources'

const dash = '—'

interface AgentRow {
  agent: string
  status: string
  claims: number
  evidence: number
  missing: string[]
  warnings: string[]
  latency_ms: number
}

interface Run {
  status?: string
  message?: string | null
  reason?: string | null
  symbol: string
  run_id: string
  model_signal: string | null
  confidence: number | null
  risk_score: number | null
  data_completeness: number | null
  nodes: Array<{ node: string; latency_ms: number }>
  agents: AgentRow[]
  reconciliation: {
    claims: number
    evidence: number
    providers: number
    independent_sources: number
    agents_ok: string[]
    agents_degraded: string[]
    missing_inputs: string[]
    agreed: number
    single_source: number
    conflicted: number
    stale: number
    unavailable: number
    dimensions: Array<{
      key: string
      field: string
      status: string
      providers: string[]
      values: unknown[]
      reason: string
    }>
  } | null
  validation: {
    status: string
    verified: number
    partial: number
    conflicted: number
    stale: number
    unsupported: number
    narrative_admissible: boolean
    rejected_reason: string | null
  } | null
  narrative_source: string
  critic: Record<string, unknown> | null
  warnings: string[]
  errors: string[]
  fallbacks: string[]
  graph_version: string
  agent_schema_version: string
  scoring_version: string | null
}

const AGENT_STATE: Record<string, 'live' | 'stale' | 'unavailable'> = {
  ok: 'live', partial: 'stale', unavailable: 'unavailable', error: 'unavailable',
}

/** Specialists in execution order, then the stages that follow them. */
const SPECIALISTS = ['market', 'fundamental', 'technical', 'news', 'macro']

export default function AgentObservatory({ initialSymbol = '' }: { initialSymbol?: string }) {
  const [symbol, setSymbol] = useState(initialSymbol.toUpperCase())
  const [run, setRun] = useState<Run | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const runAnalysis = useCallback(async (requested: string) => {
    const clean = requested.trim().toUpperCase()
    if (!clean) return
    setBusy(true)
    setError(null)
    setRun(null)
    try {
      const res = await authFetch(`/api/analysis-runs/${encodeURIComponent(clean)}`)
      if (!res.ok) setError(`The pipeline answered ${res.status}.`)
      else setRun((await res.json()) as Run)
    } catch {
      setError('The analysis pipeline could not be reached.')
    } finally {
      setBusy(false)
    }
  }, [])

  function go(e: React.FormEvent) {
    e.preventDefault()
    void runAnalysis(symbol)
  }

  useEffect(() => {
    if (initialSymbol) void runAnalysis(initialSymbol)
  }, [initialSymbol, runAnalysis])

  const timing = (node: string) =>
    run?.nodes.find((n) => n.node === node)?.latency_ms ?? null

  return (
    <>
      <Panel title="Run an analysis">
        <Prose>
          Runs the full graph for one security and shows what each stage did.
          Every latency and status below is measured from the run — nothing here
          is simulated.
        </Prose>
        <form onSubmit={go} className="u-row" style={{ marginTop: 'var(--d-3)' }} role="search" aria-label="Observe a research run">
          <label htmlFor="obs-symbol" className="visually-hidden">Ticker symbol</label>
          <input
            id="obs-symbol"
            className="sys-input"
            style={{ width: 220 }}
            value={symbol}
            onChange={(ev) => setSymbol(ev.target.value)}
            placeholder="Ticker, e.g. MSFT"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" className="sys-btn sys-btn--primary" disabled={busy}>{busy ? 'Running…' : 'Run analysis'}</button>
        </form>
        {busy ? (
          <StateBlock state="waking" title="Running the analysis" detail="Providers, agents, validation" />
        ) : null}
        {error ? <p className="sys-empty" role="status" style={{ marginTop: 'var(--d-3)' }}>The pipeline is unavailable. {readerError(error)}.</p> : null}
        {run && !isAvailable(run) ? <AvailabilityNote payload={run} /> : null}
      </Panel>

      {run && isAvailable(run) ? (
        <>
          <Panel title="Versions" subtitle={`${run.symbol} · run ${run.run_id}`}>
            <Strip
              metrics={[
                { label: 'Graph', value: run.graph_version },
                { label: 'Agent schema', value: run.agent_schema_version },
                { label: 'Scoring', value: run.scoring_version ?? dash },
                { label: 'Narrative', value: run.narrative_source },
              ]}
            />
          </Panel>

          <Panel title="Specialists" subtitle="Each reads the same evidence" flush>
            <div className="sys-scroll-x">
              <table className="sys-table">
                <thead>
                  <tr>
                    <th scope="col">Specialist</th>
                    <th scope="col">Result</th>
                    <th scope="col" className="num">Claims</th>
                    <th scope="col" className="num">Time (ms)</th>
                    <th scope="col">Missing</th>
                  </tr>
                </thead>
                <tbody>
                  {SPECIALISTS.map((name) => {
                    const agent = run.agents.find((a) => a.agent === name)
                    return (
                      <tr key={name}>
                        <td>{plainWords(name)}</td>
                        <td>
                          <Status
                            state={agent ? AGENT_STATE[agent.status] ?? 'unknown' : 'unavailable'}
                            label={agent ? agent.status : 'not run'}
                          />
                        </td>
                        <td className="num"><Value value={agent?.claims ?? null} kind="count" /></td>
                        <td className="num"><Value value={timing(name)} kind="magnitude" digits={1} /></td>
                        <td>
                          {agent?.missing.length
                            ? plainWords(agent.missing.join(', '))
                            /* A specialist that failed lists nothing missing, which is not the same. */
                            : agent?.status === 'ok' ? 'Nothing' : <span className="sys-null">—</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Panel>

          {run.reconciliation ? (
            <Panel title="Reconciliation" subtitle={`${timing('reconcile')?.toFixed(1) ?? dash} ms`}>
              <Strip
                metrics={[
                  { label: 'Claims', value: run.reconciliation.claims, kind: 'count' },
                  { label: 'Evidence', value: run.reconciliation.evidence, kind: 'count' },
                  { label: 'Providers', value: run.reconciliation.providers, kind: 'count' },
                  { label: 'Independent sources', value: run.reconciliation.independent_sources, kind: 'count' },
                  { label: 'Agreed', value: run.reconciliation.agreed, kind: 'count' },
                  { label: 'Single source', value: run.reconciliation.single_source, kind: 'count' },
                  { label: 'Conflicted', value: run.reconciliation.conflicted, kind: 'count' },
                ]}
              />
              <Prose>
                Providers and independent sources differ when vendors resell one
                upstream. Counting those twice would inflate apparent
                corroboration exactly where a reader would lean on it.
              </Prose>
              {run.reconciliation.agents_degraded.length ? (
                <Prose>Degraded this run: {run.reconciliation.agents_degraded.join(', ')}.</Prose>
              ) : null}
              {run.reconciliation.dimensions.filter((row) => row.status === 'CONFLICTED').map((row) => (
                <p key={row.key} className="sys-empty" style={{ marginTop: 'var(--d-2)' }}>
                  <Status state="blocked" label="Sources conflict" /> {row.field.replace(/_/g, ' ')}: {row.providers.map((p) => sourceName(p)).join(', ')} — {row.reason}.
                  Values: {row.values.map(String).join(' / ')}
                </p>
              ))}
            </Panel>
          ) : null}

          {run.validation ? (
            <Panel title="Validation" subtitle={`${timing('validate')?.toFixed(1) ?? dash} ms`}>
              <Strip
                metrics={[
                  { label: 'Verified', value: run.validation.verified, kind: 'count' },
                  { label: 'Partial', value: run.validation.partial, kind: 'count' },
                  { label: 'Conflicted', value: run.validation.conflicted, kind: 'count' },
                  { label: 'Stale', value: run.validation.stale, kind: 'count' },
                  { label: 'Unsupported', value: run.validation.unsupported, kind: 'count' },
                ]}
              />
              {!run.validation.narrative_admissible ? (
                <p className="sys-empty" style={{ marginTop: 'var(--d-3)' }}>
                  <Status state="blocked" label="Narrative withheld" /> {run.validation.rejected_reason ?? 'it failed validation'}
                </p>
              ) : null}
            </Panel>
          ) : null}

          <Panel title="Quantitative engine" subtitle={`${timing('score')?.toFixed(1) ?? dash} ms`}>
            <Prose>
              The scoring engine&apos;s own result for this run. Nothing after it
              may change these four values. A run reads fewer inputs than the main
              analysis, so its figures can differ a little from that one.
            </Prose>
            <Strip
              metrics={[
                { label: 'Model signal', value: run.model_signal ?? dash },
                { label: 'Risk', value: run.risk_score, kind: 'count' },
                { label: 'Confidence', value: run.confidence, kind: 'count' },
                {
                  label: 'Data completeness',
                  value: run.data_completeness === null ? dash
                    : `${Math.round(run.data_completeness * 100)}%`,
                },
              ]}
            />
          </Panel>

          <Panel title="Critic" subtitle="Optional, and cannot change a number">
            {run.critic ? (
              <dl className="av__dl">
                {Object.entries(run.critic).map(([k, v]) => (
                  <div key={k}>
                    <dt>{plainWords(k)}</dt>
                    <dd>{typeof v === 'boolean' ? (v ? 'Yes' : 'No') : typeof v === 'object' ? JSON.stringify(v) : plainWords(String(v))}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="sys-empty">Not recorded for this run.</p>
            )}
          </Panel>

          {run.errors.length || run.fallbacks.length || run.warnings.length ? (
            <Panel title="What degraded">
              {run.errors.length ? <Prose>Errors: {run.errors.join('; ')}</Prose> : null}
              {run.fallbacks.length ? <Prose>Fallbacks: {run.fallbacks.map((f) => f.replace(/_/g, ' ')).join(', ')}</Prose> : null}
              {run.warnings.length ? <Prose>Warnings: {run.warnings.slice(0, 6).join('; ')}</Prose> : null}
            </Panel>
          ) : null}
        </>
      ) : null}
    </>
  )
}

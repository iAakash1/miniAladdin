'use client'

/**
 * The traceability surface: one security's claims and whether they hold up.
 *
 * This is where the architecture's central assertion is checkable by hand. A
 * sentence the product shows about a security should reduce to claims here,
 * and each claim to the evidence handles beside it. A claim marked
 * UNSUPPORTED or CONFLICTED is the system reporting that one of its own
 * statements did not survive checking — which is the behaviour worth showing
 * an operator, so failures are rendered first rather than filtered out.
 */

import { useCallback, useEffect, useState } from 'react'

import { DataTable } from '@/components/system/DataTable'
import { Panel, Prose, Status, Strip } from '@/components/system'
import { readerError } from '@/lib/failure'
import { authFetch } from '@/lib/persistence'
import ClaimInspector, { type Claim, type EvidenceRecord } from '@/components/terminal/evidence/ClaimInspector'

/* The Claim shape is imported from the drawer rather than restated here: the
   list and the drawer must agree about what a claim is, and two copies of one
   interface is exactly how they would stop agreeing. */

interface AgentRow {
  agent: string
  status: string
  claims: unknown[]
  missing: string[]
  warnings: string[]
  latency_ms: number
}

interface Report {
  status: string
  verified: number
  partial: number
  conflicted: number
  stale: number
  unsupported: number
  narrative_admissible: boolean
  rejected_reason: string | null
  findings: Array<{ claim_id: string; status: string; rule: string; detail: string }>
}

interface Payload {
  symbol: string
  status: string
  detail?: string
  model_signal: string | null
  confidence: number | null
  risk_score: number | null
  validation: Report
  agents: AgentRow[]
  claims: Claim[]
  evidence: unknown[]
  agent_schema_version: string
}

const STATE: Record<string, 'live' | 'stale' | 'unavailable' | 'blocked'> = {
  VERIFIED: 'live',
  PARTIAL: 'stale',
  STALE: 'stale',
  CONFLICTED: 'unavailable',
  UNSUPPORTED: 'blocked',
}

export default function EvidenceAudit({
  initialSymbol = '',
  initialEvidenceId,
}: {
  initialSymbol?: string
  initialEvidenceId?: string
}) {
  const [symbol, setSymbol] = useState(initialSymbol)
  const [inspecting, setInspecting] = useState<Claim | null>(null)
  const [data, setData] = useState<Payload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async (raw: string) => {
    const clean = raw.trim().toUpperCase()
    if (!clean) return
    setBusy(true)
    setError(null)
    setData(null)
    try {
      const res = await authFetch(`/api/agents/${encodeURIComponent(clean)}/validation`)
      if (!res.ok) {
        setError(`The evidence pipeline answered ${res.status}.`)
      } else {
        const payload = (await res.json()) as Payload
        setData(payload)
        if (initialEvidenceId) {
          const claim = payload.claims?.find((item) => item.evidence_ids.includes(initialEvidenceId))
          if (claim) setInspecting(claim)
        }
      }
    } catch {
      setError('The evidence pipeline could not be reached.')
    } finally {
      setBusy(false)
    }
  }, [initialEvidenceId])

  useEffect(() => {
    if (initialSymbol) void load(initialSymbol)
  }, [initialSymbol, load])

  function run(e: React.FormEvent) {
    e.preventDefault()
    void load(symbol)
  }

  // Failures first: a passing claim is unremarkable, a refused one is the
  // reason this page exists.
  const ordered = data?.claims
    ? [...data.claims].sort((a, b) => {
        const rank = (s: string) => (s === 'VERIFIED' ? 1 : 0)
        return rank(a.validation_status) - rank(b.validation_status)
      })
    : []

  return (
    <Panel title="Evidence audit" subtitle="Claims, sources and whether they hold up">
      <Prose>
        Runs the agent pipeline for one security and shows every claim it made
        with the evidence supporting it. Nothing here decides anything — the
        signal is the scoring engine&apos;s and travels alongside.
      </Prose>

      <form onSubmit={run} className="u-row" style={{ marginTop: 'var(--d-3)' }} role="search" aria-label="Audit a ticker">
        <label htmlFor="audit-symbol" className="visually-hidden">Ticker symbol</label>
        <input
          id="audit-symbol"
          className="sys-input"
          style={{ width: 220 }}
          value={symbol}
          onChange={(ev) => setSymbol(ev.target.value)}
          placeholder="Ticker, e.g. MSFT"
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit" className="sys-btn sys-btn--primary" disabled={busy}>{busy ? 'Running…' : 'Audit'}</button>
      </form>

      {error ? <p className="sys-empty" role="status" style={{ marginTop: 'var(--d-3)' }}>The pipeline is unavailable. {readerError(error)}.</p> : null}

      {data && data.status !== 'ok' ? (
        <p className="sys-empty" style={{ marginTop: 'var(--d-3)' }}>
          No evidence for {data.symbol}: {data.detail ?? 'no provider answered'}.
        </p>
      ) : null}

      {data && data.status === 'ok' ? (
        <>
          <Strip
            metrics={[
              { label: 'Model signal', value: data.model_signal ?? '—' },
              { label: 'Validation', value: data.validation.status },
              { label: 'Claims', value: data.claims.length, kind: 'count' },
              { label: 'Evidence', value: data.evidence.length, kind: 'count' },
            ]}
          />
          <Strip
            metrics={[
              { label: 'Verified', value: data.validation.verified, kind: 'count' },
              { label: 'Partial', value: data.validation.partial, kind: 'count' },
              { label: 'Conflicted', value: data.validation.conflicted, kind: 'count' },
              { label: 'Stale', value: data.validation.stale, kind: 'count' },
              { label: 'Unsupported', value: data.validation.unsupported, kind: 'count' },
            ]}
          />

          {!data.validation.narrative_admissible ? (
            <p className="sys-empty" style={{ marginTop: 'var(--d-3)' }}>
              <Status state="blocked" label="Narrative withheld" /> {data.validation.rejected_reason ?? 'it failed validation'}.
              The generated explanation did not survive checking, so the
              deterministic summary is served instead. A narrative that fails
              validation is withheld rather than shown with a footnote.
            </p>
          ) : null}

          <DataTable
            rows={data.agents}
            rowKey={(a) => a.agent}
            density="compact"
            filterPlaceholder="Filter agents"
            empty="No agent reported."
            columns={[
              { key: 'agent', header: 'Agent', sort: (a) => a.agent, render: (a) => a.agent },
              { key: 'status', header: 'Status', sort: (a) => a.status, render: (a) => a.status },
              {
                key: 'claims', header: 'Claims', numeric: true,
                sort: (a) => a.claims.length, render: (a) => a.claims.length,
              },
              {
                key: 'missing', header: 'Missing inputs',
                text: (a) => a.missing.join(' '),
                sort: (a) => a.missing.length,
                render: (a) => <span className="xp__why">{a.missing.join(', ') || '—'}</span>,
              },
              {
                key: 'latency', header: 'Latency', unit: 'ms', numeric: true,
                sort: (a) => a.latency_ms, render: (a) => a.latency_ms.toFixed(1),
              },
            ]}
          />

          {ordered.length === 0 ? (
            <p className="sys-empty" style={{ marginTop: 'var(--d-3)' }}>No agent made a claim about this security.</p>
          ) : (
            <ul className="bg__reasons">
              {ordered.map((c) => (
                <li key={c.claim_id} className="bg__reason">
                  {/* A button, not a list item with a click handler: following a
                      claim to its evidence is the point of this surface, and it
                      has to be reachable by keyboard. */}
                  <button
                    type="button"
                    className="ci__open"
                    onClick={() => setInspecting(c)}
                    aria-haspopup="dialog"
                  >
                    <span className="bg__reason-label">
                      <Status state={STATE[c.validation_status] ?? 'unknown'} label={c.validation_status} />
                      {' '}{c.statement}
                    </span>
                    <span className="bg__reason-detail">
                      {c.agent} · {c.evidence_ids.length
                        ? `${c.evidence_ids.length} evidence record${c.evidence_ids.length === 1 ? '' : 's'}`
                        : 'no evidence'}
                      {c.validation_note ? ` · ${c.validation_note}` : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <Prose>Schema {data.agent_schema_version}</Prose>

          {inspecting ? (
            <ClaimInspector
              claim={inspecting}
              evidence={data.evidence as EvidenceRecord[]}
              onClose={() => setInspecting(null)}
            />
          ) : null}
        </>
      ) : null}
    </Panel>
  )
}

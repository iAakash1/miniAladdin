'use client'

/**
 * Operational posture, for an operator.
 *
 * The access decision is not made here. This component asks the backend and
 * renders whatever it is given; a reader without the capability receives 403
 * and sees that, which is the honest outcome — the alternative, hiding the
 * link and calling that protection, leaves the endpoint open to anyone who
 * types the path.
 *
 * Everything shown is posture rather than material: whether a capability is
 * configured, never the value that configures it. "Clerk is configured" is
 * operationally useful; the key is not, and it is not here to leak.
 */

import { useEffect, useState } from 'react'

import { Panel, Prose, StateBlock, Status, Strip } from '@/components/system'
import { authFetch } from '@/lib/persistence'

interface Vendor {
  vendor: string
  configured: boolean
  cooling_down: boolean
  requests: number
  success_pct: number | null
}

interface Diagnostics {
  environment: string
  build_commit: string
  persistence: { configured: boolean; reachable: boolean }
  authentication: { clerk_configured: boolean }
  paper_trading: { enabled: boolean; reason: string | null }
  providers: Record<string, unknown>
  metrics: { counters?: Record<string, number>; window_seconds?: number }
  deployment_versions?: {
    backend?: string
    inference?: string
    inference_status?: string
  }
}

type Load =
  | { kind: 'loading' }
  | { kind: 'forbidden' }
  | { kind: 'error'; detail: string }
  | { kind: 'ready'; data: Diagnostics }

function vendorRows(providers: Record<string, unknown>): Vendor[] {
  const byCapability = (providers?.['by_capability'] ?? {}) as Record<string, unknown>
  const seen = new Map<string, Vendor>()
  for (const group of Object.values(byCapability)) {
    if (!Array.isArray(group)) continue
    for (const entry of group as Vendor[]) {
      if (entry && typeof entry.vendor === 'string' && !seen.has(entry.vendor)) {
        seen.set(entry.vendor, entry)
      }
    }
  }
  return [...seen.values()].sort((a, b) => a.vendor.localeCompare(b.vendor))
}

export default function AdminDiagnostics() {
  const [load, setLoad] = useState<Load>({ kind: 'loading' })

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const res = await authFetch('/api/admin/diagnostics')
        if (!live) return
        if (res.status === 401 || res.status === 403) {
          setLoad({ kind: 'forbidden' })
          return
        }
        if (!res.ok) {
          setLoad({ kind: 'error', detail: `The server answered ${res.status}.` })
          return
        }
        setLoad({ kind: 'ready', data: (await res.json()) as Diagnostics })
      } catch {
        if (live) setLoad({ kind: 'error', detail: 'The diagnostics endpoint could not be reached.' })
      }
    })()
    return () => {
      live = false
    }
  }, [])

  // Waiting, refused and failed are said inside the panel the figures would
  // fill, so the page keeps one frame whatever the answer.
  if (load.kind === 'loading') {
    return (
      <Panel title="Diagnostics" state="waking">
        <StateBlock state="waking" title="Reading operational state" detail="This takes one request" />
      </Panel>
    )
  }

  if (load.kind === 'forbidden') {
    return (
      <Panel title="Diagnostics" state="blocked">
        <StateBlock
          state="blocked"
          title="This account is not an operator"
          detail="The check is made on the server."
        >
          <Prose>
            Diagnostics are gated on the backend, not on whether the link was
            drawn. This account is signed in and refused, which is the same
            answer it would get by requesting the path directly.
          </Prose>
        </StateBlock>
      </Panel>
    )
  }

  if (load.kind === 'error') {
    return (
      <Panel title="Diagnostics" state="unavailable">
        <StateBlock state="unavailable" title="The operational state could not be read" detail={load.detail} />
      </Panel>
    )
  }

  const d = load.data
  const vendors = vendorRows(d.providers)
  const configured = vendors.filter((v) => v.configured).length
  const cooling = vendors.filter((v) => v.cooling_down).length
  const frontendCommit = process.env.NEXT_PUBLIC_BUILD_SHA ?? 'unknown'
  const backendCommit = d.deployment_versions?.backend ?? d.build_commit ?? 'unknown'
  const inferenceCommit = d.deployment_versions?.inference ?? 'unknown'
  const knownCommits = [frontendCommit, backendCommit, inferenceCommit]
    .filter((commit) => commit && commit !== 'unknown')
  const versionMismatch = new Set(knownCommits).size > 1

  const capabilities: Array<[string, string]> = [
    ['Persistence', d.persistence.configured ? 'Configured' : 'Absent'],
    ['Database reachable', d.persistence.reachable ? 'Yes' : 'No'],
    ['Clerk', d.authentication.clerk_configured ? 'Configured' : 'Absent'],
    ['Paper trading', d.paper_trading.enabled ? 'Enabled' : 'Closed'],
  ]
  const services: Array<[string, string]> = [
    ['Frontend', frontendCommit.slice(0, 12)],
    ['Backend', backendCommit.slice(0, 12)],
    ['Inference', inferenceCommit.slice(0, 12)],
  ]

  return (
    <>
      <Strip
        metrics={[
          { label: 'Environment', value: d.environment },
          { label: 'Build', value: d.build_commit.slice(0, 12) || '—' },
          { label: 'Metrics window', value: d.metrics?.window_seconds ?? null, kind: 'sessions' },
        ]}
      />

      <Panel
        title="Deployment versions"
        subtitle={`Inference state: ${d.deployment_versions?.inference_status ?? 'unknown'}`}
        state={versionMismatch ? 'blocked' : knownCommits.length === 3 ? 'recorded' : 'unknown'}
        flush
      >
        <table className="sys-table">
          <caption className="visually-hidden">Repository revision each service is running</caption>
          <thead>
            <tr><th scope="col">Service</th><th scope="col">Revision</th></tr>
          </thead>
          <tbody>
            {services.map(([name, sha]) => (
              <tr key={name}><td>{name}</td><td className="sys-mono">{sha}</td></tr>
            ))}
          </tbody>
        </table>
        {versionMismatch ? (
          <p className="wl-note">
            <Status state="blocked" label="Version mismatch" /> The frontend, backend and inference service are not running the same repository revision.
          </p>
        ) : knownCommits.length < 3 ? (
          <p className="wl-note">
            At least one service did not report a deployment SHA, so equality cannot be established.
          </p>
        ) : null}
      </Panel>

      <Panel title="Capabilities configured" subtitle="Whether each one has what it needs, never the values that configure it" flush>
        <table className="sys-table">
          <caption className="visually-hidden">Whether each capability is configured</caption>
          <thead>
            <tr><th scope="col">Capability</th><th scope="col">State</th></tr>
          </thead>
          <tbody>
            {capabilities.map(([name, value]) => (
              <tr key={name}><td>{name}</td><td>{value}</td></tr>
            ))}
          </tbody>
        </table>
        {!d.paper_trading.enabled && d.paper_trading.reason ? (
          <p className="wl-note">{d.paper_trading.reason}</p>
        ) : null}
      </Panel>

      <Panel
        title="Providers"
        subtitle={vendors.length ? `${vendors.length} vendors · ${configured} configured · ${cooling} cooling down` : undefined}
        flush={vendors.length > 0}
      >
        {vendors.length === 0 ? (
          <p className="sys-empty">No vendor reported state on this instance.</p>
        ) : (
          <table className="sys-table">
            <caption className="visually-hidden">Each vendor and whether it is answering</caption>
            <thead>
              <tr><th scope="col">Vendor</th><th scope="col">State</th></tr>
            </thead>
            <tbody>
              {vendors.map((v) => (
                <tr key={v.vendor}>
                  <td>{v.vendor}</td>
                  <td>
                    <Status
                      state={
                        !v.configured ? 'unavailable' : v.cooling_down ? 'stale' : 'live'
                      }
                      label={
                        !v.configured ? 'no credential' : v.cooling_down ? 'cooling down' : 'answering'
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </>
  )
}

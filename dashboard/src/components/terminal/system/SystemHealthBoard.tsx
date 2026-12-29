'use client'

import { formatMoment } from '@/lib/quantity'
import { capitalised } from '@/lib/text'
import Link from 'next/link'
import { useEffect, useState } from 'react'

import { Grid, Panel, StateBlock, Status, Strip, Value, type ResearchState } from '@/components/system'
import EngineText from '@/components/system/EngineText'
import { readerError } from '@/lib/failure'

type HealthState = 'READY' | 'DEGRADED' | 'BLOCKED' | 'UNAVAILABLE' | 'NOT_CONFIGURED'

interface ComponentHealth {
  component: string
  status: HealthState
  critical: boolean
  reason: string
  version?: string | null
  detail: Record<string, unknown>
}

interface SystemHealth {
  status: HealthState
  checked_at: string
  components: ComponentHealth[]
  summary: Record<HealthState, number>
  process_memory?: {
    rss_mb?: number | null
    peak_rss_mb?: number | null
    memory_limit_mb?: number | null
    memory_utilization_percent?: number | null
    rss_source?: string
  }
  provider_concurrency?: {
    limit?: number
    active?: number
    peak_active?: number
  }
}

const STATE: Record<HealthState, ResearchState> = {
  READY: 'live',
  DEGRADED: 'stale',
  BLOCKED: 'blocked',
  UNAVAILABLE: 'unavailable',
  NOT_CONFIGURED: 'unknown',
}

const LABEL: Record<string, string> = {
  api: 'API',
  persistence: 'Persistence',
  authentication: 'Authentication',
  agent_graph: 'Agent graph',
  narrative_pipeline: 'Narrative pipeline',
  research_registry: 'Research registry',
  data_registry: 'PIT data registry',
  final_holdout: 'Final holdout',
  quant_inference: 'Quant inference',
  'providers.market': 'Market providers',
  'providers.fundamentals': 'Fundamental providers',
  'providers.news': 'News providers',
  'providers.macro': 'Macro providers',
  'providers.filings': 'Filing providers',
}

/** The component's own reason, with a missing setting named in plain words. */
const why = (reason: string): string => (/ is (not set|missing|unset)\b/.test(reason) ? `${readerError(reason)}.` : capitalised(reason))

export default function SystemHealthBoard({ compact = false }: { compact?: boolean }) {
  const [health, setHealth] = useState<SystemHealth | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    fetch('/api/system/health')
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((payload: SystemHealth) => { if (live) setHealth(payload) })
      .catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [])

  if (failed) {
    return (
      <Panel title="System state" state="unavailable">
        <StateBlock state="unavailable" title="The component report could not be read" detail="No component is described as ready without it." />
      </Panel>
    )
  }
  if (!health) {
    return (
      <Panel title="System state" state="waking">
        <StateBlock state="waking" title="Reading system state" detail="Registries, providers, graph and governance" />
      </Panel>
    )
  }

  if (compact) {
    const critical = health.components.filter((row) => row.critical && row.status !== 'READY')
    const rss = health.process_memory?.rss_mb
    return (
      <Panel
        title="System state"
        subtitle={[
          `${health.summary.READY} ready`,
          `${health.summary.DEGRADED} degraded`,
          `${health.summary.BLOCKED} blocked`,
          `${health.summary.UNAVAILABLE} unavailable`,
          typeof rss === 'number' ? `${Math.round(rss).toLocaleString('en-US')} MB in use` : null,
        ].filter(Boolean).join(' · ')}
        state={STATE[health.status]}
        actions={<Link href="/terminal/system" className="sys-meta sys-meta--strong">Inspect system →</Link>}
      >
        <p className="sys-empty">
          {critical.length
            ? `Critical constraints: ${critical.map((row) => LABEL[row.component] ?? row.component).join(', ')}.`
            : 'No critical component reports a constraint.'}
        </p>
      </Panel>
    )
  }

  const memory = health.process_memory
  const pool = health.provider_concurrency

  return (
    <>
      <Strip metrics={[
        { label: 'Ready', value: health.summary.READY, kind: 'count' },
        { label: 'Degraded', value: health.summary.DEGRADED, kind: 'count' },
        { label: 'Blocked', value: health.summary.BLOCKED, kind: 'count' },
        { label: 'Unavailable', value: health.summary.UNAVAILABLE, kind: 'count' },
        { label: 'Not configured', value: health.summary.NOT_CONFIGURED, kind: 'count' },
      ]} />

      <Panel
        title="Components"
        subtitle={`Checked ${formatMoment(health.checked_at)}`}
        state={STATE[health.status]}
        flush
      >
        <div className="sys-scroll-x">
          <table className="sys-table" style={{ minWidth: 720 }}>
            <caption className="visually-hidden">Each component, whether it is critical, its state and why</caption>
            <thead>
              <tr>
                <th scope="col">Component</th>
                <th scope="col">Role</th>
                <th scope="col">State</th>
                <th scope="col">Why</th>
                <th scope="col">Version</th>
              </tr>
            </thead>
            <tbody>
              {health.components.map((row) => (
                <tr key={row.component}>
                  <td style={{ whiteSpace: 'nowrap' }}>{LABEL[row.component] ?? row.component}</td>
                  <td className="sys-meta">{row.critical ? 'Critical' : 'Optional'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}><Status state={STATE[row.status]} label={row.status} /></td>
                  <td>
                    <span className="sys-meta sys-note">
                      {/ is (not set|missing|unset)\b/.test(row.reason) ? why(row.reason) : <EngineText text={row.reason} />}
                    </span>
                  </td>
                  <td>{row.version ? <span className="sys-mono sys-meta">{row.version}</span> : <span className="sys-null">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="wl-note">Ready is withheld whenever a critical research constraint remains.</p>
      </Panel>

      <Grid variant="halves">
        <Panel
          title="Process memory"
          subtitle="Read from the running server"
          state={!health.process_memory ? 'unavailable' : (health.process_memory.memory_utilization_percent ?? 0) >= 85 ? 'blocked' : 'live'}
          badge={memory?.memory_limit_mb ? 'Measured' : 'Limit unknown'}
          badgeTone={memory?.memory_limit_mb ? 'pass' : 'muted'}
          flush
        >
          <table className="sys-table sys-table--kv">
            <caption className="visually-hidden">Memory used by the API process</caption>
            <tbody>
              <tr><td>Current</td><td><Value value={memory?.rss_mb} kind="count" unit="MB" /></td></tr>
              <tr><td>Peak</td><td><Value value={memory?.peak_rss_mb} kind="count" unit="MB" /></td></tr>
              <tr><td>Limit</td><td><Value value={memory?.memory_limit_mb} kind="count" unit="MB" /></td></tr>
              <tr><td>Share of limit</td><td><Value value={memory?.memory_utilization_percent} kind="percent" /></td></tr>
            </tbody>
          </table>
          <p className="wl-note">Current and peak memory come from the running API process; the limit is reported only when the platform or deployment declares it.</p>
        </Panel>
        <Panel title="Provider concurrency" subtitle="One shared pool for all vendor calls" state="live" flush>
          <table className="sys-table sys-table--kv">
            <caption className="visually-hidden">Vendor calls running at once</caption>
            <tbody>
              <tr><td>Running now</td><td><Value value={pool?.active} kind="count" /></td></tr>
              <tr><td>Most at once</td><td><Value value={pool?.peak_active} kind="count" /></td></tr>
              <tr><td>Limit</td><td><Value value={pool?.limit} kind="count" /></td></tr>
            </tbody>
          </table>
          <p className="wl-note">Evidence collection shares one bounded pool. Capability budgets further limit how many upstream vendors one request may consult.</p>
        </Panel>
      </Grid>
    </>
  )
}

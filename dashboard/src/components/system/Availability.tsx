'use client'

/**
 * One way to say "not here, and here is why".
 *
 * Three surfaces each invented their own version of this and each one reached
 * the reader as a status code: "Request failed: 404" on the performance page,
 * an HTTP 500 on covariance, a bare credential warning on paper trading. None
 * of those is a reason, and two of the three were not even faults — a
 * deployment that never received a regenerable artifact and a feature nobody
 * configured are both working as designed.
 *
 * So the backend now returns a typed state and this renders it. The split that
 * matters is between states that are *expected* — nothing to show, not
 * configured, not enough data — and states that are faults. The first kind get
 * a calm explanation; only the second kind should read as something being
 * wrong, because a reader who is told every absence is an error stops
 * believing the ones that are.
 *
 * Technical detail is available but never the headline: it goes behind a
 * disclosure, so an operator can read it and an ordinary reader is not handed
 * a reason code they cannot act on.
 */

import { Panel, Prose, StateBlock } from '@/components/system'
import type { ResearchState } from '@/components/system'
import { plainWords } from './state-meaning'

export type AvailabilityStatus =
  | 'AVAILABLE' | 'EMPTY' | 'PARTIAL' | 'STALE' | 'NOT_CONFIGURED'
  | 'INSUFFICIENT_DATA' | 'UNSUPPORTED' | 'DEPENDENCY_UNAVAILABLE'
  | 'PERMISSION_DENIED' | 'ERROR'

export interface AvailabilityPayload {
  status?: string
  message?: string | null
  reason?: string | null
  remedy?: string | null
  detail?: Record<string, unknown> | null
}

/** Expected absences read calmly; faults read as faults. */
const STATE: Record<AvailabilityStatus, ResearchState> = {
  AVAILABLE: 'live',
  EMPTY: 'recorded',
  PARTIAL: 'stale',
  STALE: 'stale',
  NOT_CONFIGURED: 'recorded',
  INSUFFICIENT_DATA: 'recorded',
  UNSUPPORTED: 'blocked',
  DEPENDENCY_UNAVAILABLE: 'unavailable',
  PERMISSION_DENIED: 'blocked',
  ERROR: 'error',
}

const TITLE: Record<AvailabilityStatus, string> = {
  AVAILABLE: 'Available',
  EMPTY: 'Nothing recorded',
  PARTIAL: 'Partially available',
  STALE: 'Not current',
  NOT_CONFIGURED: 'Not configured',
  INSUFFICIENT_DATA: 'Not enough data',
  UNSUPPORTED: 'Not supported',
  DEPENDENCY_UNAVAILABLE: 'A dependency is unavailable',
  PERMISSION_DENIED: 'Not permitted',
  ERROR: 'The request failed',
}

/** A detail's value in words: "experiment id EXP-006, target fwd_rank_21". */
function spell(value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (Array.isArray(value)) return value.map(spell).join(', ')
  if (typeof value === 'object') {
    return Object.entries(value).map(([k, v]) => `${k.replace(/_/g, ' ')} ${spell(v)}`).join(', ')
  }
  return String(value)
}

export function isAvailable(payload: { status?: string } | null | undefined): boolean {
  // Absent status means a route that predates this vocabulary; treated as
  // available so older endpoints keep rendering.
  return !payload?.status || payload.status === 'AVAILABLE'
}

function normalise(status: string | undefined): AvailabilityStatus {
  return (status && status in STATE ? status : 'ERROR') as AvailabilityStatus
}

export function AvailabilityNote({ payload }: { payload: AvailabilityPayload }) {
  const status = normalise(payload.status)
  const detail = payload.detail && Object.keys(payload.detail).length ? payload.detail : null

  return (
    <StateBlock
      state={STATE[status]}
      title={TITLE[status]}
      // The reason code in words only when there is no sentence to say it:
      // "No artifact." above a message that explains the same thing is noise.
      detail={payload.reason && !payload.message ? `${plainWords(payload.reason)}.` : undefined}
    >
      {payload.message ? <Prose>{payload.message}</Prose> : null}
      {payload.remedy ? <Prose>{payload.remedy}</Prose> : null}
      {detail ? (
        <details className="av__detail">
          <summary>Technical detail</summary>
          <dl className="av__dl">
            {Object.entries(detail).map(([k, v]) => (
              <div key={k}>
                <dt>{plainWords(k)}</dt>
                <dd>{spell(v)}</dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
    </StateBlock>
  )
}

/** The same note inside a titled panel, for a whole workspace section. */
export function AvailabilityPanel(
  { title, payload }: { title: string; payload: AvailabilityPayload },
) {
  const status = normalise(payload.status)
  // A calm absence carries no badge: "Recorded" over "Nothing recorded" says
  // two opposite things about the same panel.
  const state = STATE[status] === 'recorded' ? undefined : STATE[status]
  return (
    <Panel title={title} state={state}>
      <AvailabilityNote payload={payload} />
    </Panel>
  )
}

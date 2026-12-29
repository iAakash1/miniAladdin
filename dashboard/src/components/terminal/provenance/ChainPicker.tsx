/**
 * Chooses which label and model to trace.
 *
 * Options come from the registry rather than a hardcoded pair, so the picker
 * offers what actually has a chain and nothing else. A selector listing
 * combinations with no recorded lineage would send the reader to an empty
 * workspace, which reads as a broken page rather than as an untraced model.
 */
'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'

import { Panel, StateBlock } from '@/components/system'
import { Toolbar, ToolbarGroup, ToolbarSpacer } from '@/components/system/composition'
import { readResource } from '@/lib/resource'
import { modelName, targetName } from '@/lib/text'

interface Row { model_id: string; label: string; status?: string }

export default function ChainPicker({ label, model }: { label: string; model: string }) {
  const router = useRouter()
  /**
   * Three states, deliberately not two.
   *
   * A registry that could not be read and a registry holding nothing are
   * different facts, and collapsing both to an empty array makes the second
   * message a lie whenever the first is what happened — or the reverse. The
   * third case is a response that arrived without a leaderboard at all, which
   * is a malformed payload rather than an empty one.
   */
  const [state, setState] = useState<
    | { status: 'reading' }
    | { status: 'ready'; rows: Row[] }
    | { status: 'malformed' }
    | { status: 'failed'; detail: string }
  >({ status: 'reading' })

  useEffect(() => {
    let alive = true
    readResource<{ leaderboard?: Row[] }>('/api/ml/registry', 'artifact')
      .then((d) => {
        if (!alive) return
        setState(Array.isArray(d.leaderboard)
          ? { status: 'ready', rows: d.leaderboard }
          : { status: 'malformed' })
      })
      .catch((e: Error) => { if (alive) setState({ status: 'failed', detail: e.message }) })
    return () => { alive = false }
  }, [])

  const rows = state.status === 'ready' ? state.rows : null

  const labels = useMemo(() => [...new Set((rows ?? []).map((r) => r.label))].sort(), [rows])
  const models = useMemo(
    () => [...new Set((rows ?? []).filter((r) => r.label === label).map((r) => r.model_id))].sort(),
    [rows, label],
  )

  const go = (nextLabel: string, nextModel: string) => {
    router.push(
      `/terminal/provenance?label=${encodeURIComponent(nextLabel)}&model=${encodeURIComponent(nextModel)}`,
    )
  }

  if (state.status === 'failed') {
    return (
      <Panel title="Model and target" state="unavailable">
        <StateBlock
          state="unavailable"
          title="The registry could not be read"
          detail={`${state.detail}. The chain below still loads for the address given; only the picker is unavailable.`}
        />
      </Panel>
    )
  }
  if (state.status === 'malformed') {
    return (
      <Panel title="Model and target" state="unavailable">
        <StateBlock
          state="unavailable"
          title="The registry responded without a leaderboard"
          detail="The response arrived but did not carry the field this picker reads. That is a different failure from an empty registry, and no list is shown in its place."
        />
      </Panel>
    )
  }
  if (rows && !rows.length) {
    return (
      <Panel title="Model and target" state="recorded">
        <StateBlock
          state="recorded"
          title="No models are registered"
          detail="The registry was read and holds no entries. That is a measured emptiness, not a failure to look."
        />
      </Panel>
    )
  }

  // The picker is the row of controls above the chain it chooses, not a card of
  // its own: the chain's panel already names what is traced.
  return (
    <Toolbar>
      {rows?.length ? (
        <>
          <ToolbarGroup label="Target">
            <select
              className="sys-input" value={label} aria-label="Prediction target to trace"
              onChange={(e) => {
                const nextLabel = e.target.value
                const first = (rows ?? []).find((r) => r.label === nextLabel)?.model_id
                if (first) go(nextLabel, first)
              }}
            >
              {labels.map((l) => <option key={l} value={l}>{targetName(l)}</option>)}
            </select>
          </ToolbarGroup>
          <ToolbarGroup label="Model">
            <select
              className="sys-input" value={models.includes(model) ? model : ''} aria-label="Model to trace"
              onChange={(e) => go(label, e.target.value)}
            >
              {!models.includes(model) ? <option value="">{modelName(model)}</option> : null}
              {models.map((m) => <option key={m} value={m}>{modelName(m)}</option>)}
            </select>
          </ToolbarGroup>
        </>
      ) : null}
      <ToolbarSpacer />
      <span className="sys-meta">
        {state.status === 'reading'
          ? 'Reading the registry…'
          : `${models.length} ${models.length === 1 ? 'model is' : 'models are'} registered for this target`}
      </span>
    </Toolbar>
  )
}

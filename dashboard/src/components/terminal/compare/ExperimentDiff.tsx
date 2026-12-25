/**
 * Experiment difference engine.
 *
 * What changed between two experiments, and — the harder discipline — what a
 * difference does and does not license you to say.
 *
 * Two experiments differ in many ways at once: features, universe, model set,
 * window, cost assumptions. Attributing a change in IC to any one of them is
 * not something a diff can support, so nothing here is presented as a cause.
 * The panel says this out loud, because a table of before-and-after numbers is
 * an invitation to draw exactly that conclusion.
 */
'use client'

import Link from 'next/link'
import { Fragment, useEffect, useMemo, useState } from 'react'

import { Panel, Prose, StateBlock, Status, Value } from '@/components/system'
import { readerError } from '@/lib/failure'
import { yesNo } from '@/lib/format'
import { recordVisit } from '@/lib/research/history'
import { ObjectHeader, TableSkeleton } from '@/components/system/composition'
import { readResource } from '@/lib/resource'
import { formatMoment } from '@/lib/quantity'
import { targetName } from '@/lib/text'

interface Detail {
  experiment_id?: string
  void?: boolean
  void_reason?: string | null
  definition?: Record<string, unknown>
  fingerprint?: string
  generated_at?: string
  git_commit?: string
  runtime_seconds?: number
  dataset?: Record<string, unknown>
  features_used?: string[]
  dataset_sources?: { dataset_id: string }[]
  primary_target?: string
  leaderboard?: Record<string, unknown>[]
  fold_rows?: unknown[]
  trials_used_for_correction?: number
  probability_of_backtest_overfitting?: Record<string, unknown>
}

type Change = 'same' | 'changed' | 'added' | 'removed' | 'absent'

interface Row {
  label: string
  group: string
  a: string
  b: string
  change: Change
  note?: string
  /** The values are identifiers (features, datasets, commits), set in the
   *  code face so they read as names. */
  code?: boolean
}

const CHANGE_STATE: Record<Change, 'recorded' | 'experimental' | 'candidate' | 'unavailable' | 'blocked'> = {
  same: 'recorded',
  changed: 'experimental',
  added: 'candidate',
  removed: 'blocked',
  absent: 'unavailable',
}

const CHANGE_LABEL: Record<Change, string> = {
  same: 'Same',
  changed: 'Changed',
  added: 'Added',
  removed: 'Removed',
  absent: 'Not recorded',
}

function show(v: unknown): string {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(4)
  if (typeof v === 'object') return JSON.stringify(v).slice(0, 60)
  const s = String(v)
  return s.length > 60 ? `${s.slice(0, 59)}…` : s
}

function compareValues(label: string, group: string, a: unknown, b: unknown, note?: string): Row {
  const missingA = a === null || a === undefined
  const missingB = b === null || b === undefined
  const change: Change = missingA && missingB
    ? 'absent'
    : missingA ? 'added'
      : missingB ? 'removed'
        : show(a) === show(b) ? 'same' : 'changed'
  return { label, group, a: show(a), b: show(b), change, note }
}

export default function ExperimentDiff() {
  const [ids, setIds] = useState<string[]>([])
  const [left, setLeft] = useState('EXP-006')
  const [right, setRight] = useState('EXP-007')
  // Each side is tagged with the id it was fetched for, so a stale response is
  // filtered at render rather than cleared inside the effect. The clear-then-
  // refetch shape drops a frame showing neither the old value nor the new.
  const [aRaw, setA] = useState<{ id: string; data: Detail } | null>(null)
  const [bRaw, setB] = useState<{ id: string; data: Detail } | null>(null)
  const [errors, setErrors] = useState<string[]>([])

  useEffect(() => {
    let alive = true
    readResource<{ experiments?: { experiment_id: string }[] }>('/api/quant/experiments', 'artifact')
      .then((d) => { if (alive) setIds((d.experiments ?? []).map((e: { experiment_id: string }) => e.experiment_id)) })
      .catch((e: Error) => { if (alive) setErrors((p) => [...p, `list: ${readerError(e.message)}`]) })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    let alive = true
    const load = (id: string, set: (d: { id: string; data: Detail }) => void) => {
      readResource<Detail>(`/api/quant/experiments/${encodeURIComponent(id)}`, 'artifact')
        .then((d) => { if (alive) set({ id, data: d }) })
        .catch((e: Error) => { if (alive) setErrors((p) => [...p, `${id}: ${readerError(e.message)}`]) })
    }
    load(left, setA)
    load(right, setB)
    recordVisit({ kind: 'experiment', id: left, label: left })
    recordVisit({ kind: 'experiment', id: right, label: right })
    return () => { alive = false }
  }, [left, right])

  const a = aRaw?.id === left ? aRaw.data : null
  const b = bRaw?.id === right ? bRaw.data : null

  const rows = useMemo((): Row[] => {
    if (!a || !b) return []
    const featuresA = new Set(a.features_used ?? [])
    const featuresB = new Set(b.features_used ?? [])
    const sourcesA = new Set((a.dataset_sources ?? []).map((s) => s.dataset_id))
    const sourcesB = new Set((b.dataset_sources ?? []).map((s) => s.dataset_id))

    const featureAdds = [...featuresB].filter((f) => !featuresA.has(f))
    const featureDrops = [...featuresA].filter((f) => !featuresB.has(f))
    const sourceAdds = [...sourcesB].filter((s) => !sourcesA.has(s))
    const sourceDrops = [...sourcesA].filter((s) => !sourcesB.has(s))

    return [
      compareValues('Experiment', 'Identity', a.experiment_id, b.experiment_id),
      compareValues('Void', 'Identity', yesNo(a.void ?? false), yesNo(b.void ?? false)),
      compareValues('Generated', 'Identity', a.generated_at && formatMoment(a.generated_at), b.generated_at && formatMoment(b.generated_at)),
      { ...compareValues('Commit', 'Identity', a.git_commit?.slice(0, 10), b.git_commit?.slice(0, 10)), code: true },
      { ...compareValues('Fingerprint', 'Identity', a.fingerprint?.slice(0, 14), b.fingerprint?.slice(0, 14)), code: true },

      compareValues('Primary target', 'Design', a.primary_target && targetName(a.primary_target), b.primary_target && targetName(b.primary_target)),
      compareValues('Features used', 'Design', a.features_used?.length, b.features_used?.length),
      {
        label: 'Features added', group: 'Design',
        a: '—', b: featureAdds.length ? featureAdds.join(', ') : '—',
        change: featureAdds.length ? 'added' : 'same', code: featureAdds.length > 0,
      },
      {
        label: 'Features removed', group: 'Design',
        a: featureDrops.length ? featureDrops.join(', ') : '—', b: '—',
        change: featureDrops.length ? 'removed' : 'same', code: featureDrops.length > 0,
      },
      compareValues('Dataset sources', 'Design', sourcesA.size, sourcesB.size),
      {
        label: 'Sources added', group: 'Design',
        a: '—', b: sourceAdds.length ? sourceAdds.join(', ') : '—',
        change: sourceAdds.length ? 'added' : 'same', code: sourceAdds.length > 0,
      },
      {
        label: 'Sources removed', group: 'Design',
        a: sourceDrops.length ? sourceDrops.join(', ') : '—', b: '—',
        change: sourceDrops.length ? 'removed' : 'same', code: sourceDrops.length > 0,
      },

      compareValues('Models evaluated', 'Scale', a.leaderboard?.length, b.leaderboard?.length),
      compareValues('Folds', 'Scale', a.fold_rows?.length, b.fold_rows?.length),
      compareValues(
        'Trials for correction', 'Scale', a.trials_used_for_correction, b.trials_used_for_correction,
        'The count every significance claim is corrected against. A larger search needs a larger t to mean the same thing.',
      ),
      compareValues('Runtime, seconds', 'Scale', a.runtime_seconds, b.runtime_seconds),
    ]
  }, [a, b])

  const counts = useMemo(() => {
    const out: Record<Change, number> = { same: 0, changed: 0, added: 0, removed: 0, absent: 0 }
    for (const r of rows) out[r.change] += 1
    return out
  }, [rows])

  return (
    <>
      <ObjectHeader
        glyph="Δ"
        name="Difference"
        kind="experiment against experiment"
        state={a && b ? 'recorded' : 'waking'}
        detail={`${left} → ${right}`}
        facts={[
          { label: 'Fields compared', value: rows.length || null, kind: 'count' },
          { label: 'Changed', value: rows.length ? counts.changed : null, kind: 'count' },
          { label: 'Added', value: rows.length ? counts.added : null, kind: 'count' },
          { label: 'Removed', value: rows.length ? counts.removed : null, kind: 'count' },
          { label: 'Same', value: rows.length ? counts.same : null, kind: 'count' },
          { label: 'Not recorded either side', value: rows.length ? counts.absent : null, kind: 'count' },
        ]}
        actions={
          <>
            <Link href="/terminal/experiments" className="sys-btn">Experiments</Link>
            <Link href="/terminal/compare" className="sys-btn">Compare models</Link>
          </>
        }
      />

      {errors.length ? (
        <Panel title="Unavailable" state="unavailable">
          <StateBlock
            state="unavailable"
            title="One or both experiments could not be read"
            detail={`${[...new Set(errors)].join('; ')}. A diff needs both sides; nothing is compared against a placeholder.`}
          />
        </Panel>
      ) : null}

      {/* The two pickers sit in the head of the table they drive, so the
          page needs no separate panel just to hold them. */}
      <Panel
        title="Difference"
        subtitle={`${left} → ${right}`}
        state={a && b ? undefined : 'waking'}
        flush
        actions={
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--d-2)', alignItems: 'center' }}>
            <select className="sys-input" value={left} onChange={(e) => setLeft(e.target.value)} aria-label="Left experiment">
              {ids.map((id) => <option key={id} value={id}>{id}</option>)}
            </select>
            <span className="sys-meta">against</span>
            <select className="sys-input" value={right} onChange={(e) => setRight(e.target.value)} aria-label="Right experiment">
              {ids.map((id) => <option key={id} value={id}>{id}</option>)}
            </select>
          </div>
        }
      >
        {!a || !b ? <TableSkeleton rows={12} columns={4} /> : (
          <div className="sys-scroll-x">
            <table className="sys-table">
              <thead>
                <tr>
                  <th scope="col" style={{ minWidth: 170 }}>Field</th>
                  <th scope="col" style={{ minWidth: 160 }}>{left}</th>
                  <th scope="col" style={{ minWidth: 160 }}>{right}</th>
                  <th scope="col" style={{ minWidth: 100 }}>Change</th>
                </tr>
              </thead>
              <tbody>
                {[...new Set(rows.map((r) => r.group))].map((group) => (
                  <Fragment key={group}>
                    <tr>
                      <td colSpan={4} className="sys-label" style={{ background: 'var(--p-sunken)' }}>
                        {group}
                      </td>
                    </tr>
                    {rows.filter((r) => r.group === group).map((r) => (
                      <tr key={r.label}>
                        <td title={r.note}>{r.label}</td>
                        <td className={r.code ? 'sys-mono xd-code' : 'num'} style={{ textAlign: 'left', whiteSpace: 'normal' }}>{r.code && r.a === '—' ? <span className="sys-null">—</span> : r.a}</td>
                        <td className={r.code ? 'sys-mono xd-code' : 'num'} style={{ textAlign: 'left', whiteSpace: 'normal' }}>{r.code && r.b === '—' ? <span className="sys-null">—</span> : r.b}</td>
                        <td><Status state={CHANGE_STATE[r.change]} label={CHANGE_LABEL[r.change]} /></td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="What a difference does not tell you">
        <Prose>
          Two experiments differ in many ways at once. Nothing above is presented
          as a cause: attributing a change in a result to any single difference is
          not something a diff can support, and a table of before-and-after
          numbers is an invitation to do exactly that.
        </Prose>
        <Prose>
          If the trial count grew between these two, every significance claim
          in the later one is measured against a higher bar — the best of a
          larger search reaches a larger statistic by chance alone. A result
          that looks similar across the pair may therefore be weaker in the
          later experiment even where the number is unchanged.
        </Prose>
        {a && b ? (
          <table className="sys-table" style={{ marginTop: 'var(--d-2)' }}>
            <thead>
              <tr>
                <th scope="col">Field</th>
                <th scope="col" className="num">{left}</th>
                <th scope="col" className="num">{right}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Trials for correction</td>
                <td className="num"><Value value={a.trials_used_for_correction ?? null} kind="count" /></td>
                <td className="num"><Value value={b.trials_used_for_correction ?? null} kind="count" /></td>
              </tr>
            </tbody>
          </table>
        ) : null}
      </Panel>
    </>
  )
}

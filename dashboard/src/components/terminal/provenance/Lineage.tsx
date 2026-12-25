/**
 * Provenance: where a model's numbers came from, and where trust in them
 * stopped.
 *
 * One chain, read top to bottom: source data, point-in-time returns, features,
 * universe, model, backtest, attribution. Each stage says what kind of claim
 * it is (observed by a vendor, derived here, or a model's output), because
 * telling a measurement from an inference is what a reader opens a lineage to
 * do. The evidence each stage recorded opens beneath it as tables, not as raw
 * JSON.
 *
 * Under the chain are the promotion gates for the same model version, each
 * with what was measured and the bar it had to clear. A gate that missed and a
 * gate nobody measured are drawn differently: the first needs a better model,
 * the second needs a measurement.
 */
'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'

import Icon from '@/components/shell/Icon'
import { Panel, StateBlock, Status, Value, type ResearchState } from '@/components/system'
import { TableSkeleton } from '@/components/system/composition'
import { Relations } from '@/components/system/Relations'
import { plainWords } from '@/components/system/state-meaning'
import { readerError } from '@/lib/failure'
import {
  columnDigits, columnsOf, eligibleText, fieldLabel, gatesOf, kindLabel, NAMED_VALUES, pickEntry, planFields, recorded, stageName,
  tidyDigits, WORD_VALUES, type Field, type RegistryEntry,
} from '@/lib/provenance'
import { format, formatMoment } from '@/lib/quantity'
import { readResource } from '@/lib/resource'
import { capitalised, modelName, targetName } from '@/lib/text'

interface Stage {
  stage: string
  kind: string
  detail?: string
  evidence?: unknown
}

interface Chain {
  status?: string
  chain?: Stage[]
  dataset_version?: string
  content_hash?: string
  git_commit?: string
  message?: string
}

interface Loaded {
  chain: Chain
  /** Null when the registry could not be read, which is not the same as empty. */
  entries: RegistryEntry[] | null
  registryError: string | null
}

/** OBSERVED is a measurement; DERIVED and MODEL_PREDICTED are this system's own. */
function kindState(kind: string): ResearchState {
  switch (kind) {
    case 'OBSERVED': return 'recorded'
    case 'MODEL_PREDICTED': return 'experimental'
    case 'DERIVED': return 'candidate'
    default: return 'unknown'
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const isPrimitive = (v: unknown): boolean =>
  v === null || v === undefined || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
const isRecordList = (v: unknown): v is Record<string, unknown>[] =>
  Array.isArray(v) && v.length > 0 && v.every(isRecord)

/** A short line beside a stage's name, so the chain reads without opening it. */
function stageSummary(s: Stage): string | null {
  const ev = s.evidence
  if (!recorded(ev)) return 'Nothing recorded'
  if (Array.isArray(ev)) return `${ev.length} ${ev.length === 1 ? 'dataset' : 'datasets'}`
  if (!isRecord(ev)) return null
  if (s.stage === 'features' && Array.isArray(ev.features)) return `${ev.features.length} features`
  if (s.stage === 'universe' && typeof ev.size === 'number') {
    return `${ev.size} names${typeof ev.snapshots === 'number' ? `, ${ev.snapshots} monthly snapshots` : ''}`
  }
  if (s.stage === 'model' && isRecord(ev.walk_forward) && Array.isArray(ev.walk_forward.folds)) {
    return `${ev.walk_forward.folds.length} walk-forward folds`
  }
  if (s.stage === 'attribution' && typeof ev.alpha_t_stat === 'number') {
    return `alpha t-stat ${format(ev.alpha_t_stat, 'tstat', { signed: false }).text}`
  }
  return null
}

export default function Lineage({ label, model }: { label: string; model: string }) {
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set())

  useEffect(() => {
    let alive = true
    Promise.all([
      readResource<Chain>(`/api/ml/provenance/${encodeURIComponent(label)}/${encodeURIComponent(model)}`, 'artifact'),
      // The gates are read from the registry. If it fails the chain still
      // draws, and the gates panel says the registry could not be read.
      // A 200 can still say the registry is unavailable; that is not an empty registry.
      readResource<{ status?: string; reason?: string; entries?: RegistryEntry[] }>('/api/ml/registry', 'artifact')
        .then((r) => (r.status === 'available' && Array.isArray(r.entries)
          ? { entries: r.entries, registryError: null as string | null }
          : { entries: null, registryError: r.reason ?? 'The registry answered without entries' }))
        .catch((e: Error) => ({ entries: null, registryError: e.message })),
    ])
      .then(([chain, registry]) => { if (alive) setData({ chain, ...registry }) })
      .catch((e: Error) => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [label, model])

  if (error) {
    return (
      <Panel title="Chain" state="unavailable">
        <StateBlock
          state="unavailable"
          title="The chain could not be read"
          detail={`${readerError(error)}. No part of it is drawn: a chain missing a stage looks like one that skipped it.`}
        />
      </Panel>
    )
  }
  if (!data) {
    return <Panel title="Chain" state="waking" flush><TableSkeleton rows={7} columns={3} /></Panel>
  }
  const stages = data.chain.chain ?? []
  if (data.chain.status !== 'available' || !stages.length) {
    return (
      <Panel title="Chain" state="unavailable">
        <StateBlock
          state="unavailable"
          title="No chain is recorded for this model"
          detail={data.chain.message ?? 'The provenance service answered and named no stages.'}
        />
      </Panel>
    )
  }

  const entry = data.entries ? pickEntry(data.entries, model, label, data.chain.dataset_version) : null
  const count = (kind: string) => stages.filter((s) => s.kind === kind).length
  const toggle = (id: string) => setOpen((prev) => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

  return (
    <>
      <Panel
        title="Chain"
        subtitle={`${stages.length} stages · ${count('OBSERVED')} observed · ${count('DERIVED')} derived · ${count('MODEL_PREDICTED')} model output`}
        flush
      >
        <ol className="lin">
          {stages.map((s, i) => {
            const expanded = open.has(s.stage)
            const id = `lin-evidence-${s.stage}`
            const summary = stageSummary(s)
            const hasEvidence = recorded(s.evidence)
            return (
              <li key={s.stage} className="lin-row">
                <div className="lin-spine" aria-hidden>
                  <span className="lin-dot" data-kind={s.kind} />
                  {i < stages.length - 1 ? <span className="lin-line" /> : null}
                </div>
                <div className="lin-body">
                  <button
                    type="button"
                    className="lin-head sys-focusable"
                    aria-expanded={hasEvidence ? expanded : undefined}
                    aria-controls={hasEvidence && expanded ? id : undefined}
                    disabled={!hasEvidence}
                    onClick={() => toggle(s.stage)}
                  >
                    <span className="lin-stage">{stageName(s.stage)}</span>
                    <Status state={kindState(s.kind)} label={kindLabel(s.kind)} />
                    {summary ? <span className="sys-meta">{summary}</span> : null}
                    {hasEvidence ? (
                      <span className="lin-toggle">
                        {expanded ? 'Hide evidence' : 'Evidence'}
                        <Icon name="chevronDown" size={14} className="lin-caret" />
                      </span>
                    ) : null}
                  </button>
                  {s.detail ? (
                    <p className="lin-detail">
                      {/* The model stage opens with the stored id; the reader gets its name. */}
                      {s.detail.startsWith(`${model} `) ? `${modelName(model)}${s.detail.slice(model.length)}` : s.detail}
                    </p>
                  ) : null}
                  {expanded ? (
                    <div id={id} className="lin-evidence">
                      <Evidence value={s.evidence} />
                    </div>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ol>
      </Panel>

      <Gates entry={entry} registryError={data.registryError} />

      <Record label={label} model={model} chain={data.chain} entry={entry} />
    </>
  )
}

/* ── promotion gates ──────────────────────────────────────────────────── */

function Gates({ entry, registryError }: { entry: RegistryEntry | null; registryError: string | null }) {
  if (registryError) {
    return (
      <Panel title="Promotion gates" state="unavailable">
        <StateBlock
          state="unavailable"
          title="The registry could not be read"
          detail={`${readerError(registryError)}. No gate is shown as passed or failed in its place.`}
        />
      </Panel>
    )
  }
  if (!entry) {
    return (
      <Panel title="Promotion gates">
        <StateBlock
          state="unavailable"
          title="This model is not in the registry"
          detail="Without a registry entry there are no recorded gate results, so none are shown. It is not being described as passing."
        />
      </Panel>
    )
  }

  const gates = gatesOf(entry)
  const missed = gates.filter((g) => g.measured).length
  const unmeasured = gates.length - missed
  const subtitle = [
    entry.version ? `Version ${entry.version}` : null,
    entry.status ? plainWords(entry.status) : null,
    eligibleText(entry.eligible_for),
  ].filter(Boolean).join(' · ')

  if (!gates.length) {
    return (
      <Panel title="Promotion gates" subtitle={subtitle} badge="No gate unmet" badgeTone="pass">
        <StateBlock
          state="recorded"
          title="No gate is recorded as unmet"
          detail="Clearing the gates is not promotion. Promotion is a separate, deliberate step."
        />
      </Panel>
    )
  }

  return (
    <Panel
      title="Promotion gates"
      subtitle={subtitle}
      badge={`Stopped at ${gates.length} ${gates.length === 1 ? 'gate' : 'gates'}`}
      badgeTone="fail"
      flush
    >
      <div className="sys-scroll-x">
        <table className="sys-table lin-gates">
          <thead>
            <tr>
              <th scope="col">Gate</th>
              <th scope="col">Result</th>
              <th scope="col" className="num">Measured</th>
              <th scope="col" className="num">Needs</th>
              <th scope="col">Applies to</th>
            </tr>
          </thead>
          <tbody>
            {gates.map((g) => (
              <tr key={`${g.on}-${g.id}`}>
                <td title={g.id}>{g.name}</td>
                <td>
                  <Status state={g.measured ? 'blocked' : 'unavailable'} label={g.measured ? 'Missed' : 'Not measured'} />
                </td>
                <td className="num">
                  {typeof g.value === 'boolean'
                    ? (g.value ? 'Yes' : 'No')
                    : <Value value={g.value} kind={g.kind} signed={g.absolute ? false : undefined} tone={false} />}
                </td>
                <td className="num">{g.bar ?? '—'}</td>
                <td>{g.on}</td>
              </tr>
            ))}
            <tr className="gate-end">
              <td>Promotion</td>
              <td><Status state="unavailable" label="Not reached" /></td>
              <td className="num"><span className="sys-null">—</span></td>
              <td className="num">Every gate</td>
              <td><span className="sys-null">—</span></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="wl-note">
        {missed ? `${missed} ${missed === 1 ? 'gate was' : 'gates were'} measured and missed. ` : ''}
        {unmeasured
          ? `${unmeasured} ${unmeasured === 1 ? 'gate was' : 'gates were'} never measured, and an unmeasured gate stays unmet: it needs a measurement, not a better model. `
          : ''}
        Clearing every gate still is not promotion, which is a separate, deliberate step.
      </p>
    </Panel>
  )
}

/* ── record ───────────────────────────────────────────────────────────── */

function Record({ label, model, chain, entry }: {
  label: string
  model: string
  chain: Chain
  entry: RegistryEntry | null
}) {
  const commit = chain.git_commit ?? entry?.git_commit ?? null
  return (
    <Panel
      title="Record"
      subtitle="The artifact this chain was rebuilt from"
      actions={
        <>
          <Link href="/terminal/evidence" className="sys-btn sys-btn--ghost sys-btn--xs">Evidence</Link>
          <Link href="/terminal/data" className="sys-btn sys-btn--ghost sys-btn--xs">Datasets</Link>
        </>
      }
      flush
    >
      <table className="sys-table sys-table--kv">
        <tbody>
          <tr><td>Model</td><td title={model}>{modelName(model)}{entry?.version ? `, version ${entry.version}` : ''}</td></tr>
          <tr><td>Target</td><td>{targetName(label)} <span className="sys-mono sys-meta">{label}</span></td></tr>
          {entry?.training_start || entry?.training_end ? (
            <tr><td>Trained on</td><td className="sys-mono">{entry.training_start ?? '—'} – {entry.training_end ?? '—'}</td></tr>
          ) : null}
          <tr><td>Dataset version</td><td><span className="sys-mono">{chain.dataset_version ?? '—'}</span></td></tr>
          <tr><td>Content hash</td><td><span className="sys-mono">{chain.content_hash ?? '—'}</span></td></tr>
          <tr><td>Commit</td><td>{commit ? <span className="sys-mono" title={commit}>{commit.slice(0, 12)}</span> : <span className="sys-null">—</span>}</td></tr>
          {entry?.created_at ? <tr><td>Registered</td><td>{formatMoment(entry.created_at)}</td></tr> : null}
        </tbody>
      </table>
      <div className="lin-relations">
        <Relations object={{ kind: 'model', id: model, label: model, detail: label }} />
      </div>
    </Panel>
  )
}

/* ── evidence ─────────────────────────────────────────────────────────── */

/** One recorded value, written the way the rest of the product writes it. */
function Plain({ value, field, digits }: { value: unknown; field?: string; digits?: number }): ReactNode {
  if (value === null || value === undefined || value === '') return <span className="sys-null">—</span>
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'number') {
    if (Number.isInteger(value) && digits === undefined) return <Value value={value} kind="count" />
    const size = Math.abs(value)
    if (size > 0 && size < 1e-3) return <Value value={value} kind="eigenvalue" signed={false} />
    // As many decimals as the figure has: 0.1 is "0.1", not "0.1000". In a
    // column the caller passes the column's count so the decimals line up.
    return <Value value={value} kind="score" signed={false} digits={digits ?? tidyDigits(value)} />
  }
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return formatMoment(value)
    if (field && WORD_VALUES.has(field)) return plainWords(value)
    if (field && NAMED_VALUES.has(field)) return fieldLabel(value)
    // Identifiers, paths and formulas stay exactly as stored, so they can be searched for.
    if (/^[\w.-]+(\/[\w.-]+)+$/.test(value) || /^[a-z0-9]+(_[a-z0-9]+)+$/.test(value) || /^[a-z][^.]*[*=]/.test(value)) {
      return <span className="sys-mono">{value}</span>
    }
    return capitalised(value)
  }
  return <span className="sys-mono">{JSON.stringify(value)}</span>
}

function Evidence({ value }: { value: unknown }) {
  if (isRecordList(value)) return <Rows rows={value} />
  if (isRecord(value)) return <Fields record={value} depth={0} />
  return <p className="lin-detail"><Plain value={value} /></p>
}

/** A field's value as a table cell: one figure, a range, or a short list. */
function Cell({ record, field, digits }: { record: Record<string, unknown>; field: Field; digits?: number }) {
  const value = record[field.key]
  if (field.end) {
    const to = record[field.end]
    const blank = (v: unknown) => v === null || v === undefined || v === ''
    if (blank(value) && blank(to)) return <span className="sys-null">—</span>
    return <><Plain value={value} field={field.key} /> – <Plain value={to} field={field.end} /></>
  }
  if (Array.isArray(value)) {
    if (!value.length) return <span className="sys-null">None</span>
    const long = value.some((v) => typeof v === 'string' && v.length > 80)
    if (long) {
      return <ul className="lin-notes">{value.map((v, i) => <li key={i}><Plain value={v} field={field.key} /></li>)}</ul>
    }
    const ids = value.every((v) => typeof v === 'string' && /^[a-z0-9]+(_[a-z0-9]+)+$/.test(v))
    if (ids && !WORD_VALUES.has(field.key) && !NAMED_VALUES.has(field.key)) {
      return <span className="lin-ids">{value.map((v) => <span key={String(v)} className="sys-mono">{String(v)}</span>)}</span>
    }
    return <>{value.map((v, i) => <span key={i}>{i ? ', ' : ''}<Plain value={v} field={field.key} /></span>)}</>
  }
  if (isRecord(value) && !Object.keys(value).length) return <span className="sys-null">Not recorded</span>
  return <Plain value={value} field={field.key} digits={digits} />
}

const numeric = (rows: Record<string, unknown>[], key: string) =>
  rows.every((r) => r[key] === null || r[key] === undefined || typeof r[key] === 'number')

/** A list of records as one table, at most twelve rows before it asks. */
function Rows({ rows }: { rows: Record<string, unknown>[] }) {
  const [all, setAll] = useState(false)
  const columns = columnsOf(rows)
  const digits = new Map(columns.map((c) => [c.key, columnDigits(rows.map((r) => r[c.key]))]))
  const shown = all ? rows : rows.slice(0, 12)
  return (
    <>
      <div className="sys-scroll-x">
        <table className="sys-table sys-table--compact">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={!c.end && numeric(rows, c.key) && c.key !== 'index' ? 'num' : undefined}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={i}>
                {columns.map((c) => (
                  <td key={c.key} className={!c.end && numeric(rows, c.key) && c.key !== 'index' ? 'num' : undefined}>
                    <Cell record={r} field={c} digits={digits.get(c.key)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 12 ? (
        <button type="button" className="sys-btn sys-btn--ghost sys-btn--xs lin-more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? 'Show the first 12' : `Show all ${rows.length}`}
        </button>
      ) : null}
    </>
  )
}

/**
 * A record as a short table of readings, followed by any nested groups.
 *
 * Nested records of plain values become their own small tables. Two of them
 * with the same keys (factor loadings and their t-stats) share one table, a
 * column each. A long run of shares between zero and one (feature importance)
 * is drawn as a ranked list with bars.
 */
function Fields({ record, depth }: { record: Record<string, unknown>; depth: number }) {
  // `top` repeats the head of `values`, which is already drawn in full.
  const keys = Object.keys(record).filter((k) => !(k === 'top' && isRecord(record.values)))
  const plan = planFields(keys)
  const simple = plan.filter((f) => {
    const v = record[f.key]
    // An empty group reads as one row that says so, not a heading over nothing.
    return f.end || isPrimitive(v) || (Array.isArray(v) && v.every(isPrimitive)) || (isRecord(v) && !Object.keys(v).length)
  })
  const Heading = depth === 0 ? 'h3' : 'h4'
  const nested = plan.filter((f) => !simple.includes(f))

  // Pair nested records of numbers that share their keys.
  const flat = (v: unknown): v is Record<string, unknown> => isRecord(v) && Object.values(v).every(isPrimitive)
  const shape = (v: Record<string, unknown>) => Object.keys(v).sort().join('|')
  const paired = new Set<string>()
  const groups: Array<{ fields: Field[] }> = []
  for (const f of nested) {
    if (paired.has(f.key)) continue
    const v = record[f.key]
    if (flat(v)) {
      const partners = nested.filter((o) => o.key !== f.key && !paired.has(o.key) && flat(record[o.key]) && shape(record[o.key] as Record<string, unknown>) === shape(v))
      if (partners.length) {
        partners.forEach((p) => paired.add(p.key))
        paired.add(f.key)
        groups.push({ fields: [f, ...partners] })
        continue
      }
    }
    groups.push({ fields: [f] })
  }

  return (
    <>
      {simple.length ? (
        <table className="sys-table sys-table--kv sys-table--compact">
          <tbody>
            {simple.map((f) => (
              <tr key={f.key}>
                <td>{f.label}</td>
                <td className="lin-value"><Cell record={record} field={f} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {groups.map(({ fields }) => {
        const head = fields[0]
        const value = record[head.key]
        if (fields.length > 1) {
          const rows = Object.keys(value as Record<string, unknown>)
          const places = fields.map((f) => columnDigits(Object.values(record[f.key] as Record<string, unknown>)))
          return (
            <section key={head.key} className="lin-group">
              <Heading className="lin-group__title">{head.key === 'betas' ? 'Factor loadings' : head.label}</Heading>
              <table className="sys-table sys-table--compact">
                <thead>
                  <tr>
                    <th scope="col">{head.key === 'betas' ? 'Factor' : 'Name'}</th>
                    {fields.map((f) => <th key={f.key} scope="col" className="num">{f.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r}>
                      <td title={r}>{fieldLabel(r)}</td>
                      {fields.map((f, j) => (
                        <td key={f.key} className="num"><Plain value={(record[f.key] as Record<string, unknown>)[r]} digits={places[j]} /></td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )
        }
        return (
          <section key={head.key} className="lin-group">
            <Heading className="lin-group__title">{head.label}</Heading>
            <Nested value={value} depth={depth} />
          </section>
        )
      })}
    </>
  )
}

function Nested({ value, depth }: { value: unknown; depth: number }) {
  if (isRecordList(value)) return <Rows rows={value} />
  if (isRecord(value)) {
    const entries = Object.entries(value)
    const shares = entries.length > 6 && entries.every(([, v]) => typeof v === 'number' && v >= 0 && v <= 1)
    if (shares) return <Ranked entries={entries as Array<[string, number]>} />
    if (depth >= 2) return <p className="lin-detail sys-mono">{JSON.stringify(value)}</p>
    return <Fields record={value} depth={depth + 1} />
  }
  return <p className="lin-detail sys-mono">{JSON.stringify(value)}</p>
}

/** Shares, largest first, each with a bar against the largest. */
function Ranked({ entries }: { entries: Array<[string, number]> }) {
  const sorted = [...entries].sort((a, b) => b[1] - a[1])
  const top = sorted[0]?.[1] || 1
  return (
    <ol className="lin-ranked">
      {sorted.map(([name, v]) => (
        <li key={name}>
          <span className="sys-mono lin-ranked__name">{name}</span>
          <span className="lin-ranked__bar" aria-hidden><span style={{ width: `${(v / top) * 100}%` }} /></span>
          <span className="lin-ranked__value"><Value value={v} kind="share" /></span>
        </li>
      ))}
    </ol>
  )
}

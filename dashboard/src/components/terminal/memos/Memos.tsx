/**
 * Research notebook.
 *
 * Four fields, in the order a claim has to be made: thesis, evidence, risks,
 * conclusion. Evidence before conclusion is the whole structure — a memo that
 * states its conclusion first is an opinion looking for support.
 *
 * References are attached from the object catalogue, so a claim points at the
 * experiment or gate it rests on rather than naming it in prose that no later
 * reader can follow back.
 *
 * Nothing here is generated. Every word is the reader's.
 */
'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'

import { Grid, Panel, Strip } from '@/components/system'
import { Segmented, Toolbar, ToolbarGroup } from '@/components/system/composition'
import { addReference, createMemo, deleteMemo, removeReference, updateMemo, useMemos, type Memo } from '@/lib/research/memos'
import { usePinnedObjects, useRecentObjects } from '@/lib/research/history'
import { KINDS, href as objectHref, type ResearchObject } from '@/lib/research/objects'

/** Epoch milliseconds as the front of an ISO string (UTC); a value that is not a time is no value, not an exception. */
const isoPrefix = (ms: number, length: number) =>
  Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, length) : '—'

const FIELDS: { key: keyof Pick<Memo, 'thesis' | 'evidence' | 'risks' | 'conclusion'>; label: string; hint: string; rows: number }[] = [
  { key: 'thesis', label: 'Thesis', hint: 'What you think is true, stated so it could be wrong.', rows: 3 },
  { key: 'evidence', label: 'Evidence', hint: 'What supports it, and how strong that support is.', rows: 5 },
  { key: 'risks', label: 'Risks', hint: 'What would make this wrong. A memo with none has not been examined.', rows: 4 },
  { key: 'conclusion', label: 'Conclusion', hint: 'What follows, and what would change it.', rows: 3 },
]

export default function Memos({ initialId }: { initialId?: string }) {
  const all = useMemos()
  const recent = useRecentObjects()
  const pinned = usePinnedObjects()
  const [selectedId, setSelectedId] = useState<string | null>(initialId ?? null)
  const [editing, setEditing] = useState(false)

  const selected = useMemo(
    () => all.find((m) => m.id === selectedId) ?? all[0] ?? null,
    [all, selectedId],
  )

  const attachable = useMemo(() => {
    const seen = new Set<string>()
    const out: ResearchObject[] = []
    for (const o of [...pinned, ...recent]) {
      const k = `${o.kind}:${o.id}`
      if (seen.has(k)) continue
      seen.add(k)
      out.push(o)
    }
    return out.slice(0, 12)
  }, [pinned, recent])

  return (
    <>
      <Strip metrics={[
        { label: 'Memos', value: all.length, kind: 'count' },
        { label: 'Drafts', value: all.filter((m) => m.status === 'draft').length, kind: 'count' },
        { label: 'Open', value: all.filter((m) => m.status === 'open').length, kind: 'count' },
        { label: 'Resolved', value: all.filter((m) => m.status === 'resolved').length, kind: 'count' },
        { label: 'References', value: all.reduce((s, m) => s + m.references.length, 0), kind: 'count' },
      ]} />

      <Toolbar>
        <ToolbarGroup label="Related pages">
          <Link href="/terminal/evidence" className="sys-btn">Evidence</Link>
          <Link href="/terminal/experiments" className="sys-btn">Experiments</Link>
          <Link href="/terminal/timeline" className="sys-btn">Timeline</Link>
        </ToolbarGroup>
      </Toolbar>

      <Grid variant="wide">
        <Panel
          title="Notebook"
          subtitle={`${all.length} memo${all.length === 1 ? '' : 's'}`}
          flush={all.length > 0}
          actions={
            <button
              type="button"
              className="sys-btn sys-btn--ghost sys-btn--xs"
              onClick={() => { const m = createMemo(); setSelectedId(m.id); setEditing(true) }}
            >
              New memo
            </button>
          }
        >
          {all.length === 0 ? (
            <p className="sys-empty">
              No memos yet. A memo records a claim and what it rests on, so a later reader can check
              whether the evidence still says the same thing.
            </p>
          ) : (
            <div className="sys-scroll-x">
              <table className="sys-table">
                <caption className="visually-hidden">Your memos</caption>
                <thead>
                  <tr>
                    <th scope="col">Memo</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="num">References</th>
                    <th scope="col">Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {all.map((m) => (
                    <tr key={m.id} data-selected={selected?.id === m.id ? 'true' : undefined}>
                      <td style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="sys-btn sys-btn--ghost sys-btn--xs"
                          aria-current={selected?.id === m.id ? 'true' : undefined}
                          title={m.title || 'Untitled'}
                          onClick={() => { setSelectedId(m.id); setEditing(false) }}
                        >
                          {m.title || 'Untitled'}
                        </button>
                      </td>
                      <td className="sys-meta">{m.status[0].toUpperCase() + m.status.slice(1)}</td>
                      <td className="num">{m.references.length}</td>
                      <td className="sys-meta num">{isoPrefix(m.updatedAt, 10)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        {selected ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--d-3)', minWidth: 0 }}>
            <Panel
              title="Memo"
              subtitle={isoPrefix(selected.updatedAt, 16).replace('T', ' ')}
              state={selected.status === 'resolved' ? 'recorded' : selected.status === 'open' ? 'experimental' : undefined}
              actions={
                <>
                  <Segmented<Memo['status']>
                    label="Memo status"
                    value={selected.status}
                    onChange={(s) => updateMemo(selected.id, { status: s })}
                    options={[
                      { value: 'draft', label: 'Draft' },
                      { value: 'open', label: 'Open' },
                      { value: 'resolved', label: 'Resolved' },
                    ]}
                  />
                  <button type="button" className="sys-btn sys-btn--ghost sys-btn--xs" aria-pressed={editing} onClick={() => setEditing((v) => !v)}>{editing ? 'Read' : 'Edit'}</button>
                  <button type="button" className="sys-btn sys-btn--ghost sys-btn--xs" onClick={() => { deleteMemo(selected.id); setSelectedId(null) }}>Delete</button>
                </>
              }
            >
              {editing ? (
                <input
                  className="sys-input sys-input--block"
                  style={{ marginBottom: 'var(--d-3)' }}
                  value={selected.title}
                  onChange={(e) => updateMemo(selected.id, { title: e.target.value })}
                  placeholder="Title"
                  aria-label="Memo title"
                />
              ) : (
                <h3 className="sys-lead" style={{ margin: '0 0 var(--d-3)' }}>{selected.title || 'Untitled'}</h3>
              )}

              {FIELDS.map((f) => (
                <section key={f.key} style={{ marginBottom: 'var(--d-4)' }}>
                  <div className="sys-label" style={{ marginBottom: 'var(--d-1)' }}>{f.label}</div>
                  {editing ? (
                    <>
                      <textarea
                        className="sys-input"
                        style={{ width: '100%', height: 'auto', padding: '6px 8px', resize: 'vertical', fontFamily: 'var(--font-sans)', fontSize: 'var(--t-body)', lineHeight: 'var(--lh-body)' }}
                        rows={f.rows}
                        value={selected[f.key]}
                        onChange={(e) => updateMemo(selected.id, { [f.key]: e.target.value })}
                        placeholder={f.hint}
                        aria-label={f.label}
                      />
                      <p style={{ margin: '2px 0 0', fontSize: 'var(--t-micro)', color: 'var(--ink-faint)' }}>{f.hint}</p>
                    </>
                  ) : selected[f.key] ? (
                    <p style={{ margin: 0, fontSize: 'var(--t-body)', lineHeight: 'var(--lh-body)', color: 'var(--ink)', whiteSpace: 'pre-wrap', maxWidth: '78ch' }}>
                      {selected[f.key]}
                    </p>
                  ) : (
                    <p style={{ margin: 0, fontSize: 'var(--t-meta)', color: 'var(--ink-faint)' }}>—</p>
                  )}
                </section>
              ))}
            </Panel>

            <Panel title="References" subtitle={`${selected.references.length} attached`}>
              {selected.references.length ? (
                <table className="sys-table">
                  <caption className="visually-hidden">Objects this memo rests on</caption>
                  <tbody>
                    {selected.references.map((r) => (
                      <tr key={`${r.kind}:${r.id}`}>
                        <td style={{ width: 28 }}><span className="pal-glyph">{KINDS[r.kind].glyph}</span></td>
                        <td>
                          <Link href={objectHref(r)} style={{ color: 'inherit', fontFamily: 'var(--font-num)' }}>{r.label}</Link>
                        </td>
                        <td><span className="sys-meta sys-meta--strong">{KINDS[r.kind].workspace}</span></td>
                        <td className="num">
                          <button type="button" className="sys-btn sys-btn--ghost sys-btn--xs" onClick={() => removeReference(selected.id, r)}>Remove</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="sys-empty" style={{ maxWidth: '78ch' }}>
                  Nothing attached. A claim that names its evidence in prose cannot be
                  followed back; a claim that points at the experiment can.
                </p>
              )}

              {attachable.length ? (
                <div className="hairline-top" style={{ marginTop: 'var(--d-3)', paddingTop: 'var(--d-3)' }}>
                  <div className="sys-label" style={{ marginBottom: 'var(--d-1)' }}>Attach from recent and pinned</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--d-1)' }}>
                    {attachable.map((o) => (
                      <button
                        key={`${o.kind}:${o.id}`}
                        type="button"
                        className="sys-btn sys-btn--xs"
                        onClick={() => addReference(selected.id, o)}
                        title={`${KINDS[o.kind].plural} · ${o.detail ?? ''}`}
                      >
                        {KINDS[o.kind].glyph} {o.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="sys-meta" style={{ margin: 'var(--d-3) 0 0' }}>
                  Open an object anywhere in the product and it becomes attachable here.
                </p>
              )}
            </Panel>
          </div>
        ) : (
          <Panel title="Memo">
            <p className="sys-empty">No memo selected. Create one, or choose one from the notebook.</p>
          </Panel>
        )}
      </Grid>
    </>
  )
}

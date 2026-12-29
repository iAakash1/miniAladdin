/**
 * Relationship workspace.
 *
 * The legacy graph explorer had a real graph behind it — typed nodes, typed
 * edges, per-edge provider and confidence, and temporal validity — presented as
 * a canvas. Rebuilt so the graph is one view of the data and the tables are
 * another, because a relationship list is often the faster read.
 *
 * Confidence and provider travel with every edge. A relationship asserted at
 * 0.5 by one vendor is a different claim from one asserted at 0.95 by three,
 * and a graph that draws both as a line has thrown that away.
 */
'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'

import { GraphView, typeTone, type GraphEdge, type GraphNode } from '@/components/system/GraphView'
import { Grid, Panel, Prose, Section, StateBlock, Strip, Value } from '@/components/system'
import { ChartSkeleton, Segmented, StripSkeleton, Toolbar, ToolbarGroup } from '@/components/system/composition'
import { DataTable, type DataColumn } from '@/components/system/DataTable'
import { readerError } from '@/lib/failure'
import { EDGE_LABELS, edgePhrase } from '@/lib/knowledge'
import { recordVisit } from '@/lib/research/history'
import { readResource } from '@/lib/resource'
import { sourceName } from '@/lib/sources'
import { entityName } from '@/lib/text'

interface Analytics {
  nodes?: number
  edges?: number
  density?: number
  avg_confidence?: number
  node_types?: Record<string, number>
  edge_types?: Record<string, number>
  provider_coverage?: Record<string, number>
  most_connected?: { id?: string; label?: string; degree?: number }[]
}

interface Workspace {
  roots?: string[]
  nodes?: GraphNode[]
  edges?: GraphEdge[]
  analytics?: Analytics
  shared?: unknown[]
  detail?: string
}

const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** A type key in plain words: `headquartered_in` → "Location", `company` → "Company". */
const words = (key: string): string => {
  const plain = key.replace(/_/g, ' ')
  return plain.charAt(0).toUpperCase() + plain.slice(1)
}
const relationName = (type: string): string => EDGE_LABELS[type] ?? words(type)

const HOPS = [
  { value: '1', label: '1 hop' },
  { value: '2', label: '2 hops' },
  { value: '3', label: '3 hops' },
]
const CONFIDENCE = [
  { value: '0', label: 'Any' },
  { value: '0.5', label: '≥ 0.5' },
  { value: '0.8', label: '≥ 0.8' },
  { value: '0.9', label: '≥ 0.9' },
]


export default function Relationships({ initialSymbol = 'AAPL' }: { initialSymbol?: string }) {
  const [symbol, setSymbol] = useState(initialSymbol)
  const [query, setQuery] = useState(initialSymbol)
  const [hops, setHops] = useState(2)
  const [minConfidence, setMinConfidence] = useState(0)
  // Tagged with the query it answers, so a stale response is filtered at render
  // rather than cleared inside the effect.
  const [result, setResult] = useState<{ key: string; data: Workspace } | null>(null)
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)
  const [selected, setSelected] = useState<GraphNode | null>(null)
  const [edgeTypes, setEdgeTypes] = useState<Set<string>>(new Set())

  useEffect(() => {
    let alive = true
    const key = `${symbol}|${hops}`
    const params = new URLSearchParams({ symbols: symbol, hops: String(hops) })
    readResource<Workspace>(`/api/graph/workspace?${params}`, 'artifact')
      .then((d) => { if (alive) setResult({ key, data: d }) })
      .catch((e: Error) => { if (alive) setFailure({ key, message: e.message }) })
    return () => { alive = false }
  }, [symbol, hops])

  const queryKey = `${symbol}|${hops}`
  const data = result?.key === queryKey ? result.data : null
  const error = failure?.key === queryKey ? failure.message : null

  const allEdges = useMemo(() => data?.edges ?? [], [data])
  const allNodes = useMemo(() => data?.nodes ?? [], [data])

  const edges = useMemo(() => allEdges.filter((e) => {
    if (edgeTypes.size && !edgeTypes.has(e.type)) return false
    return (e.confidence ?? 1) >= minConfidence
  }), [allEdges, edgeTypes, minConfidence])

  /** Nodes still reachable through the surviving edges, plus the roots. */
  const nodes = useMemo(() => {
    if (!edgeTypes.size && minConfidence === 0) return allNodes
    const keep = new Set<string>(data?.roots ?? [])
    for (const e of edges) { keep.add(e.source_id); keep.add(e.target_id) }
    return allNodes.filter((x) => keep.has(x.id))
  }, [allNodes, edges, edgeTypes, minConfidence, data])

  const nodeTypes = useMemo(() => [...new Set(allNodes.map((x) => x.type))].sort(), [allNodes])
  const availableEdgeTypes = useMemo(() => [...new Set(allEdges.map((e) => e.type))].sort(), [allEdges])

  const degree = useMemo(() => {
    const d = new Map<string, number>()
    for (const e of edges) {
      d.set(e.source_id, (d.get(e.source_id) ?? 0) + 1)
      d.set(e.target_id, (d.get(e.target_id) ?? 0) + 1)
    }
    return d
  }, [edges])

  const nodeColumns: DataColumn<GraphNode>[] = useMemo(() => [
    {
      key: 'label', header: 'Entity', width: '30%', sort: (x) => x.label, text: (x) => `${x.label} ${x.description ?? ''}`,
      render: (x) => (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 7, height: 7, background: typeTone(x.type, nodeTypes), flex: 'none' }} />
          <span title={x.description ?? undefined}>{entityName(x.label)}</span>
        </span>
      ),
    },
    { key: 'type', header: 'Type', width: '16%', sort: (x) => x.type, text: (x) => words(x.type), render: (x) => <span className="sys-meta sys-meta--strong">{words(x.type)}</span> },
    { key: 'deg', header: 'Connections', numeric: true, sort: (x) => degree.get(x.id) ?? 0, render: (x) => <Value value={degree.get(x.id) ?? 0} kind="count" /> },
    {
      key: 'desc', header: 'Description', text: (x) => x.description ?? '',
      // Most providers send no description, and a column of dashes says
      // nothing; it starts hidden unless most entities carry one. The selected
      // entity's panel shows it either way.
      optional: allNodes.filter((x) => x.description).length * 2 < allNodes.length,
      render: (x) => <span className="sys-meta">{x.description ?? '—'}</span>,
    },
  ], [nodeTypes, degree, allNodes])

  const edgeColumns: DataColumn<GraphEdge>[] = useMemo(() => {
    const label = (id: string) => allNodes.find((x) => x.id === id)?.label ?? id
    return [
      { key: 'src', header: 'From', width: '22%', sort: (e) => label(e.source_id), text: (e) => label(e.source_id), render: (e) => <span>{entityName(label(e.source_id))}</span> },
      { key: 'type', header: 'Relationship', width: '18%', sort: (e) => edgePhrase(e.type), text: (e) => `${edgePhrase(e.type)} ${relationName(e.type)} ${e.type}`, render: (e) => <span className="sys-meta sys-meta--strong" title={e.type}>{edgePhrase(e.type)}</span> },
      { key: 'tgt', header: 'To', width: '22%', sort: (e) => label(e.target_id), text: (e) => label(e.target_id), render: (e) => <span>{entityName(label(e.target_id))}</span> },
      {
        key: 'conf', header: 'Confidence', unit: '0 to 1', numeric: true, sort: (e) => n(e.confidence),
        render: (e) => <Value value={n(e.confidence)} kind="share" digits={2} title="How strongly the provider asserts this relationship" />,
      },
      { key: 'prov', header: 'Source', width: '14%', sort: (e) => e.provider ?? null, text: (e) => e.provider ?? '', render: (e) => <span className="sys-meta sys-meta--strong">{sourceName(e.provider) ?? '—'}</span> },
      { key: 'from', header: 'Valid from', optional: true, sort: (e) => e.valid_from ?? null, render: (e) => <span className="sys-meta">{e.valid_from ?? '—'}</span> },
      { key: 'to', header: 'Valid to', optional: true, sort: (e) => e.valid_to ?? null, render: (e) => <span className="sys-meta">{e.valid_to ?? 'open'}</span> },
      { key: 'obs', header: 'Observed', optional: true, sort: (e) => e.observed_at ?? null, render: (e) => <span className="sys-meta">{e.observed_at ?? '—'}</span> },
    ]
  }, [allNodes])

  const selectedEdges = useMemo(
    () => (selected ? edges.filter((e) => e.source_id === selected.id || e.target_id === selected.id) : []),
    [selected, edges],
  )

  const a = data?.analytics ?? {}

  return (
    <>
      {error ? null : !data ? (
        <StripSkeleton items={7} />
      ) : allNodes.length ? (
        <Strip metrics={[
          { label: 'Entities', value: nodes.length, kind: 'count' },
          { label: 'Relationships shown', value: edges.length, kind: 'count' },
          { label: 'Relationships in all', value: allEdges.length, kind: 'count' },
          { label: 'Density', value: n(a.density), kind: 'share' },
          { label: 'Mean confidence', value: n(a.avg_confidence), kind: 'share' },
          { label: 'Entity types', value: nodeTypes.length, kind: 'count' },
          { label: 'Relationship types', value: availableEdgeTypes.length, kind: 'count' },
        ]} />
      ) : null}

      {/* Confidence is part of the query rather than a display option: a claim
          at 0.5 from one source is not the same as one at 0.95 from three. */}
      <Toolbar>
        <form
          onSubmit={(e) => { e.preventDefault(); setSymbol(query.trim().toUpperCase()); setSelected(null) }}
          style={{ display: 'flex', gap: 'var(--d-1)' }}
        >
          <input
            className="sys-input" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Ticker" aria-label="Root symbol" style={{ width: 96 }}
          />
          <button className="sys-btn" type="submit">Load</button>
        </form>
        <Segmented label="Hops from the company" options={HOPS} value={String(hops)} onChange={(v) => setHops(Number(v))} />
        <ToolbarGroup label="Confidence">
          <Segmented label="Minimum confidence" options={CONFIDENCE} value={String(minConfidence)} onChange={(v) => setMinConfidence(Number(v))} />
        </ToolbarGroup>
        {availableEdgeTypes.length ? (
          <ToolbarGroup label="Relationship">
            {/* Any number of types at once, so this is a row of toggles. */}
            <div className="sys-seg" role="group" aria-label="Relationship types">
              <button type="button" className="sys-btn" aria-pressed={edgeTypes.size === 0} onClick={() => setEdgeTypes(new Set())}>All</button>
              {availableEdgeTypes.map((t) => (
                <button
                  key={t} type="button" className="sys-btn" title={t} aria-pressed={edgeTypes.has(t)}
                  onClick={() => setEdgeTypes((prev) => {
                    const next = new Set(prev)
                    if (!next.delete(t)) next.add(t)
                    return next
                  })}
                >
                  {relationName(t)}
                </button>
              ))}
            </div>
          </ToolbarGroup>
        ) : null}
      </Toolbar>

      {error ? (
        <Panel title="Graph" state="unavailable">
          <StateBlock state="unavailable" title={`No graph for ${symbol}`} detail={`${readerError(error)}. Nothing is drawn in its place.`} />
        </Panel>
      ) : !data ? (
        <Panel title="Graph" state="waking"><ChartSkeleton height={340} /></Panel>
      ) : !allNodes.length ? (
        <Panel title="Graph" state="unavailable">
          <StateBlock state="unavailable" title={`No relationships recorded for ${symbol}`} detail={data.detail} />
        </Panel>
      ) : (
        <>
          <Panel
            title="Graph"
            subtitle={`${symbol} · ${hops} hop${hops > 1 ? 's' : ''} · ${edges.length} of ${allEdges.length} relationships shown`}
            flush
            actions={
              <Link href={`/company/${encodeURIComponent(symbol)}`} className="sys-meta sys-meta--strong">
                Open {symbol} →
              </Link>
            }
          >
            <GraphView
              nodes={nodes}
              edges={edges}
              roots={data.roots ?? []}
              selectedId={selected?.id}
              onSelect={(node) => {
                setSelected(node)
                if (node.type === 'company') {
                  const ticker = node.id.split(':')[1]
                  if (ticker) recordVisit({ kind: 'security', id: ticker, label: node.label, detail: node.type })
                }
              }}
            />
          </Panel>

          {selected ? (
            <Panel
              title="Selected entity"
              subtitle={words(selected.type)}
              state="recorded"
              actions={
                selected.type === 'company' ? (
                  <Link
                    href={`/company/${encodeURIComponent(selected.id.split(':')[1] ?? '')}`}
                    className="sys-meta sys-meta--strong"
                  >
                    Open company →
                  </Link>
                ) : null
              }
            >
              <Grid variant="halves">
                <Section title="Identity">
                  <table className="sys-table sys-table--compact">
                    <tbody>
                      <tr><td>Name</td><td>{entityName(selected.label)}</td></tr>
                      <tr><td>Type</td><td>{words(selected.type)}</td></tr>
                      <tr><td>Id</td><td className="sys-mono" style={{ wordBreak: 'break-all' }}>{selected.id}</td></tr>
                      <tr><td>Connections</td><td className="num"><Value value={degree.get(selected.id) ?? 0} kind="count" /></td></tr>
                    </tbody>
                  </table>
                </Section>
                <Section title="Description">
                  <Prose>
                    {selected.description ?? 'No description recorded.'}
                  </Prose>
                </Section>
              </Grid>

              {selectedEdges.length ? (
                <div className="hairline-top" style={{ marginTop: 'var(--d-3)', paddingTop: 'var(--d-3)' }}>
                  <Section title="Its relationships">
                    <div className="sys-scroll-x">
                      <table className="sys-table sys-table--compact">
                        <thead>
                          <tr>
                            <th scope="col">Relationship</th>
                            <th scope="col">Entity</th>
                            <th scope="col" className="num">Confidence</th>
                            <th scope="col">Source</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedEdges.map((e, i) => {
                            const other = e.source_id === selected.id ? e.target_id : e.source_id
                            const node = allNodes.find((x) => x.id === other)
                            const outgoing = e.source_id === selected.id
                            return (
                              <tr key={`${e.source_id}-${e.target_id}-${i}`}>
                                <td><span className="sys-meta sys-meta--strong" title={e.type}>{edgePhrase(e.type, outgoing)}</span></td>
                                <td>
                                  <button
                                    type="button"
                                    className="sys-btn sys-btn--ghost sys-btn--xs"
                                    onClick={() => node && setSelected(node)}
                                  >
                                    {node ? entityName(node.label) : other}
                                  </button>
                                </td>
                                <td className="num"><Value value={n(e.confidence)} kind="share" digits={2} /></td>
                                <td><span className="sys-meta sys-meta--strong">{sourceName(e.provider) ?? '—'}</span></td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </Section>
                </div>
              ) : null}
            </Panel>
          ) : (
            <Panel title="Selected entity">
              <p className="sys-empty">Choose an entity in the graph or a row below to see what it connects to.</p>
            </Panel>
          )}

          <Panel title="Entities" subtitle={`${nodes.length} in view`} flush>
            <DataTable
              columns={nodeColumns} rows={nodes} rowKey={(x) => x.id}
              density="compact" filterPlaceholder="Filter entities"
              initialSort={{ key: 'deg', direction: 'desc' }}
              selectedKey={selected?.id}
              onSelect={(x) => setSelected(x)}
            />
          </Panel>

          <Panel title="Relationships" subtitle={`${edges.length} in view`} flush>
            <DataTable
              columns={edgeColumns} rows={edges}
              rowKey={(e) => `${e.source_id}|${e.target_id}|${e.type}`}
              density="compact" filterPlaceholder="Filter relationships"
              initialSort={{ key: 'conf', direction: 'desc' }}
            />
          </Panel>

          <Grid variant="halves">
            {a.node_types ? (
              <Panel title="Entity types" flush>
                <table className="sys-table sys-table--compact">
                  <thead>
                    <tr><th scope="col">Type</th><th scope="col" className="num">Entities</th></tr>
                  </thead>
                  <tbody>
                    {Object.entries(a.node_types).sort((x, y) => y[1] - x[1]).map(([t, c]) => (
                      <tr key={t}>
                        <td>
                          <span style={{ display: 'inline-block', width: 7, height: 7, background: typeTone(t, nodeTypes), marginRight: 6 }} />
                          {words(t)}
                        </td>
                        <td className="num"><Value value={c} kind="count" /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>
            ) : null}
            {a.edge_types ? (
              <Panel title="Relationship types" flush>
                <table className="sys-table sys-table--compact">
                  <thead>
                    <tr><th scope="col">Relationship</th><th scope="col" className="num">Count</th></tr>
                  </thead>
                  <tbody>
                    {Object.entries(a.edge_types).sort((x, y) => y[1] - x[1]).map(([t, c]) => (
                      <tr key={t}><td title={t}>{relationName(t)}</td><td className="num"><Value value={c} kind="count" /></td></tr>
                    ))}
                  </tbody>
                </table>
              </Panel>
            ) : null}
            {a.provider_coverage ? (
              <Panel title="Sources" subtitle="Who asserted what" flush>
                <table className="sys-table sys-table--compact">
                  <thead>
                    <tr><th scope="col">Source</th><th scope="col" className="num">Relationships</th></tr>
                  </thead>
                  <tbody>
                    {Object.entries(a.provider_coverage).sort((x, y) => y[1] - x[1]).map(([t, c]) => (
                      <tr key={t}><td>{sourceName(t)}</td><td className="num"><Value value={c} kind="count" /></td></tr>
                    ))}
                  </tbody>
                </table>
                <p className="wl-note">
                  Every relationship here is a provider&apos;s assertion, not a
                  measurement, which is why each edge names its provider.
                </p>
              </Panel>
            ) : null}
          </Grid>
        </>
      )}
    </>
  )
}

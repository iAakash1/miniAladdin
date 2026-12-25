/**
 * Relationship graph.
 *
 * Laid out radially by hop distance from the roots, not by force simulation.
 * A physics layout looks impressive and is non-deterministic: the same graph
 * draws differently on every render, so nothing can be remembered, compared
 * across sessions, or pointed at. Hop rings mean position carries information —
 * how far a node is from what you asked about — and the same query always draws
 * the same picture.
 *
 * Within a ring, nodes are ordered by type then label, so a node keeps its place
 * when neighbours are filtered out.
 */
'use client'

import { useCallback, useMemo, useState } from 'react'

import SpokeLabel from './SpokeLabel'
import { edgePhrase } from '@/lib/knowledge'
import { sourceName } from '@/lib/sources'
import { entityName } from '@/lib/text'

export interface GraphNode {
  id: string
  type: string
  label: string
  description?: string
  route?: string
  metadata?: Record<string, unknown>
}

export interface GraphEdge {
  source_id: string
  target_id: string
  type: string
  provider?: string
  confidence?: number
  observed_at?: string
  valid_from?: string | null
  valid_to?: string | null
}

/** Stable colour per node type, assigned from a fixed palette by sorted order. */
const TYPE_TONES = [
  'var(--s-recorded)', 'var(--s-candidate)', 'var(--s-experimental)',
  'var(--s-stale)', 'var(--s-live)', 'var(--s-unavailable)', 'var(--ink-muted)',
]

export function typeTone(type: string, allTypes: string[]): string {
  const i = allTypes.indexOf(type)
  return TYPE_TONES[(i < 0 ? 0 : i) % TYPE_TONES.length]
}

interface Placed extends GraphNode {
  x: number
  y: number
  ring: number
  /** Direction from the centre, in degrees: its name is written along it. */
  angle: number
  /** Whether its ring has room for names; the rest are named when connected. */
  named: boolean
}

/** The drawing's own units. The outer ring leaves room for the names around it. */
const WIDTH = 1000
const HEIGHT = 560
const OUTER = { rx: 330, ry: 150 }
/** Names closer than this overlap. */
const NAME_ROOM = { outer: 80, inner: 12 }

/** A type key as a reader writes it: `company` → "Company". */
const typeWord = (type: string) => type.charAt(0).toUpperCase() + type.slice(1).replace(/_/g, ' ')


export function GraphView({
  nodes, edges, roots, selectedId, onSelect,
}: {
  nodes: GraphNode[]
  edges: GraphEdge[]
  roots: string[]
  selectedId?: string | null
  onSelect?: (node: GraphNode) => void
}) {
  const [hovered, setHovered] = useState<string | null>(null)

  const types = useMemo(() => [...new Set(nodes.map((n) => n.type))].sort(), [nodes])

  /** Breadth-first hop distance from the roots. Unreachable nodes get the last ring. */
  const placed = useMemo((): Placed[] => {
    if (!nodes.length) return []
    const byId = new Map(nodes.map((n) => [n.id, n]))
    const adjacency = new Map<string, string[]>()
    for (const e of edges) {
      if (!adjacency.has(e.source_id)) adjacency.set(e.source_id, [])
      if (!adjacency.has(e.target_id)) adjacency.set(e.target_id, [])
      adjacency.get(e.source_id)!.push(e.target_id)
      adjacency.get(e.target_id)!.push(e.source_id)
    }

    const ring = new Map<string, number>()
    const queue: string[] = []
    for (const r of roots) {
      if (byId.has(r)) { ring.set(r, 0); queue.push(r) }
    }
    if (!queue.length && nodes.length) { ring.set(nodes[0].id, 0); queue.push(nodes[0].id) }

    while (queue.length) {
      const id = queue.shift()!
      const d = ring.get(id)!
      for (const next of adjacency.get(id) ?? []) {
        if (!ring.has(next) && byId.has(next)) { ring.set(next, d + 1); queue.push(next) }
      }
    }

    const maxRing = Math.max(1, ...[...ring.values()])
    for (const n of nodes) if (!ring.has(n.id)) ring.set(n.id, maxRing + 1)

    const rings = new Map<number, GraphNode[]>()
    for (const n of nodes) {
      const d = ring.get(n.id)!
      const list = rings.get(d) ?? []
      list.push(n)
      rings.set(d, list)
    }

    const cx = WIDTH / 2
    const cy = HEIGHT / 2
    const maxDepth = Math.max(...rings.keys())

    const out: Placed[] = []
    for (const [depth, group] of [...rings.entries()].sort((a, b) => a[0] - b[0])) {
      // Order within a ring is stable, so filtering a neighbour does not move
      // everything else.
      const ordered = [...group].sort((a, b) => (a.type + a.label).localeCompare(b.type + b.label))
      if (depth === 0) {
        ordered.forEach((n, i) => {
          const spread = ordered.length > 1 ? (i - (ordered.length - 1) / 2) * 60 : 0
          out.push({ ...n, x: cx + spread, y: cy, ring: 0, angle: 0, named: true })
        })
        continue
      }
      const share = depth / maxDepth
      const named = ordered.length <= (depth === maxDepth ? NAME_ROOM.outer : NAME_ROOM.inner)
      ordered.forEach((n, i) => {
        const turn = (i / ordered.length) * Math.PI * 2 - Math.PI / 2
        const dx = OUTER.rx * share * Math.cos(turn)
        const dy = OUTER.ry * share * Math.sin(turn)
        out.push({ ...n, x: cx + dx, y: cy + dy, ring: depth, angle: (Math.atan2(dy, dx) * 180) / Math.PI, named })
      })
    }
    return out
  }, [nodes, edges, roots])

  const position = useMemo(() => new Map(placed.map((p) => [p.id, p])), [placed])

  const active = hovered ?? selectedId ?? null
  const connected = useMemo(() => {
    if (!active) return null
    const set = new Set<string>([active])
    for (const e of edges) {
      if (e.source_id === active) set.add(e.target_id)
      if (e.target_id === active) set.add(e.source_id)
    }
    return set
  }, [active, edges])

  // Where the drawing is wider than its panel, it opens on the centre.
  const centre = useCallback((box: HTMLDivElement | null) => {
    if (box) box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2
  }, [])

  if (!placed.length) {
    return (
      <div style={{ height: HEIGHT, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px dashed var(--rule)', color: 'var(--ink-faint)', fontFamily: 'var(--font-mono)', fontSize: 'var(--t-meta)' }}>
        Nothing matches these filters
      </div>
    )
  }

  const maxRing = Math.max(...placed.map((p) => p.ring))

  return (
    <div>
      <div className="sys-scroll-x" ref={centre}>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="Relationship graph"
        // Shrinks with its panel until the names would stop being readable,
        // and scrolls sideways after that. Never taller than it is drawn, so a
        // wide window does not blow the names up and push the rest off screen.
        style={{ display: 'block', width: '100%', minWidth: 760, height: 'auto', maxHeight: HEIGHT }}
        onMouseLeave={() => setHovered(null)}
      >
        {/* Hop rings, so distance from the query is legible as geometry. */}
        {Array.from({ length: maxRing }, (_, i) => i + 1).map((r) => {
          const share = r / maxRing
          return (
            <ellipse
              key={r}
              cx={WIDTH / 2} cy={HEIGHT / 2}
              rx={OUTER.rx * share} ry={OUTER.ry * share}
              fill="none" stroke="var(--rule)" strokeDasharray="2 4"
            />
          )
        })}

        {edges.map((e, i) => {
          const a = position.get(e.source_id)
          const b = position.get(e.target_id)
          if (!a || !b) return null
          const dim = connected ? !(connected.has(e.source_id) && connected.has(e.target_id)) : false
          const confidence = typeof e.confidence === 'number' ? e.confidence : 0.5
          return (
            <line
              key={`${e.source_id}-${e.target_id}-${e.type}-${i}`}
              x1={a.x} y1={a.y} x2={b.x} y2={b.y}
              stroke="var(--ink-faint)"
              strokeWidth={0.4 + confidence * 1.1}
              opacity={dim ? 0.06 : 0.3 + confidence * 0.3}
            >
              <title>{`${edgePhrase(e.type)} · ${sourceName(e.provider) ?? 'source not named'} · confidence ${confidence.toFixed(2)}`}</title>
            </line>
          )
        })}

        {placed.map((p) => {
          const dim = connected ? !connected.has(p.id) : false
          const isRoot = p.ring === 0
          const isSelected = selectedId === p.id
          return (
            <g
              key={p.id}
              transform={`translate(${p.x} ${p.y})`}
              opacity={dim ? 0.2 : 1}
              style={{ cursor: onSelect ? 'pointer' : 'default' }}
              onMouseEnter={() => setHovered(p.id)}
              onClick={() => onSelect?.(p)}
              tabIndex={onSelect ? 0 : undefined}
              role={onSelect ? 'button' : undefined}
              aria-label={onSelect ? `${p.label}, ${p.type}, ${isRoot ? 'the focus' : `${p.ring} hop${p.ring === 1 ? '' : 's'} away`}` : undefined}
              aria-pressed={onSelect ? isSelected : undefined}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect?.(p) }
              }}
            >
              <rect
                x={-4} y={-4} width={8} height={8}
                fill={typeTone(p.type, types)}
                stroke={isSelected ? 'var(--ink)' : 'transparent'}
                strokeWidth={isSelected ? 2 : 0}
                transform={isRoot ? 'scale(1.5)' : undefined}
              />
              {isRoot ? (
                <text
                  y={22} textAnchor="middle" fontSize={13} fontWeight={600}
                  fontFamily="var(--font-sans)" fill="var(--ink)"
                  stroke="var(--p-panel)" strokeWidth={4} paintOrder="stroke"
                >
                  {entityName(p.label)}
                </text>
              ) : p.named || connected?.has(p.id) ? (
                <SpokeLabel text={p.label} degrees={p.angle} strong={isSelected} wide />
              ) : null}
              <title>{`${entityName(p.label)}\n${typeWord(p.type)}${p.description ? `\n${p.description}` : ''}`}</title>
            </g>
          )
        })}
      </svg>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--d-3)', padding: 'var(--d-2) var(--d-3)', borderTop: '1px solid var(--rule)' }}>
        {types.map((t) => (
          <span key={t} className="sys-meta" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 7, height: 7, background: typeTone(t, types) }} />
            {typeWord(t)}
          </span>
        ))}
        <span className="sys-meta" style={{ marginLeft: 'auto' }}>
          Each ring is one step further away. A thicker line is a surer link.
        </span>
      </div>
    </div>
  )
}

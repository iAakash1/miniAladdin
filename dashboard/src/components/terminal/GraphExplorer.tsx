'use client'

import WorkBoot from '@/components/ui/WorkBoot'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'

import { Panel, StateBlock, Strip, Value } from '@/components/system'
import { StripSkeleton, Toolbar } from '@/components/system/composition'
import SpokeLabel from '@/components/system/SpokeLabel'
import { plainWords } from '@/components/system/state-meaning'
import { EDGE_LABELS, edgeRole } from '@/lib/knowledge'
import { emptySnapshot, recentSnapshot, subscribeSymbols } from '@/lib/symbols'
import { sourceName } from '@/lib/sources'
import { entityName } from '@/lib/text'

interface GraphNodeRef {
  id: string
  type: string
  label: string
  route: string | null
}

interface GraphEdgeRow {
  node: GraphNodeRef
  types: string[]
  group: string
  confidence: number
  provider: string
}

interface GraphSlice {
  /** `unavailable`: the relationship sources could not be asked, so an empty
   *  edge list is not an answer. `partial`: some could not. */
  status?: 'complete' | 'partial' | 'unavailable'
  center: GraphNodeRef
  edges: GraphEdgeRow[]
  timeline: Array<{ id: string; date: string; title: string; detail: string | null }>
  findings: Array<{ id: string; label: string; text: string; tone: 'pos' | 'neg' | 'neutral' }>
}

/* One muted hue per node type — type is structure, not decoration, so the
   palette stays within the existing token vocabulary. */
const TYPE_COLOR: Record<string, string> = {
  company: 'var(--accent)',
  person: 'var(--e-warn)',
  product: 'var(--e-pos)',
  industry: 'var(--ink-muted)',
  country: 'var(--ink-faint)',
  exchange: 'var(--ink-faint)',
  subsidiary: 'var(--ink-muted)',
  technology: 'var(--e-pos)',
}

const RADIUS = 148
const NODE_R = 6
/* Names are written in full up to this many characters, and the drawing is
   framed to hold them: about 6.3 units a character at 11.5px. */
const NAME_ROOM = 26
const FRAME = Math.round(RADIUS + NODE_R + 5 + NAME_ROOM * 6.3 + 8)

function nodeColor(type: string): string {
  return TYPE_COLOR[type] ?? 'var(--ink-muted)'
}

/**
 * Knowledge Graph Explorer — continuous traversal of the deterministic
 * graph. Every node is a valid center: selecting one re-centers the view
 * and loads its neighbours from /api/graph/expand. The layout is a
 * deterministic radial arrangement (no force simulation): identical data
 * always renders identically, which matters more than organic motion for
 * a research tool, and costs no animation frames.
 *
 * Keyboard: ↑↓ move through neighbours, ↵ recenter, ⌫ back.
 */
export default function GraphExplorer() {
  const router = useRouter()
  const params = useSearchParams()
  const recent = useSyncExternalStore(subscribeSymbols, recentSnapshot, emptySnapshot)
  const nodeId = params.get('node') || `company:${recent[0] ?? 'AAPL'}`
  const label = params.get('label') || ''

  // Tagged with the node it describes, so `loading` is derived rather than
  // held in its own state and flipped inside the effect body.
  const [settled, setSettled] = useState<{ node: string; slice: GraphSlice | null } | null>(null)
  const slice = settled?.node === nodeId ? settled.slice : null
  const loading = settled === null || settled.node !== nodeId
  const [active, setActive] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [trail, setTrail] = useState<GraphNodeRef[]>([])
  const svgRef = useRef<SVGSVGElement>(null)

  useEffect(() => {
    let alive = true
    // `setLoading(true)` used to run here, synchronously inside the effect
    // body. Loading is now derived from whether the settled slice matches the
    // node being asked for, which removes the cascading render and the stale
    // response race in one move.
    fetch(`/api/graph/expand?node=${encodeURIComponent(nodeId)}&label=${encodeURIComponent(label)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: GraphSlice | null) => {
        if (!alive) return
        setSettled({ node: nodeId, slice: data })
        setActive(0)
        if (data?.center) {
          setTrail((current) =>
            current.some((n) => n.id === data.center.id)
              ? current
              : [...current, data.center].slice(-8),
          )
        }
      })
      .catch(() => { if (alive) setSettled({ node: nodeId, slice: null }) })
    return () => {
      alive = false
    }
  }, [nodeId, label, attempt])

  // A request that failed (slice null) and a lookup the backend says it could
  // not run (`unavailable`) are the same thing to a reader: the graph was not
  // read. Neither is "no connections recorded".
  const unreadable = !loading && (slice === null || slice.status === 'unavailable')

  const recenter = useCallback(
    (node: GraphNodeRef) => {
      router.push(
        `/terminal/graph/explore?node=${encodeURIComponent(node.id)}&label=${encodeURIComponent(node.label)}`,
      )
    },
    [router],
  )

  // Memoised so the empty-array fallback is not a fresh identity each
  // render, which would invalidate the layout memo below on every pass.
  const found = useMemo(() => slice?.edges ?? [], [slice])

  /* Radial layout **grouped by relationship type**, each type given its own
     contiguous arc.
   *
   * The previous version claimed to group and did not: it walked `edges` in
   * arrival order, so twenty-eight semantically distinct relationships —
   * industry membership, exchange listing, ownership, location — were drawn
   * as one undifferentiated starburst. Every edge looked the same, which is
   * precisely what makes a graph read as "objects thrown onto a circle".
   *
   * The data was always semantic; only the picture was not. Grouping puts
   * every industry link in one sector, every ownership link in another, so
   * the shape itself carries the classification the sidebar was already
   * reporting. */
  const { positioned, groups } = useMemo(() => {
    const buckets = new Map<string, typeof found>()
    for (const edge of found) {
      const key = edge.types[0] ?? 'related'
      const bucket = buckets.get(key)
      if (bucket) bucket.push(edge)
      else buckets.set(key, [edge])
    }
    // Largest families first, so the dominant relationship reads at the top.
    const ordered = [...buckets.entries()].sort((a, b) => b[1].length - a[1].length)
    const total = found.length || 1

    // A gap between sectors is what makes the grouping visible at a glance;
    // without it adjacent families merge back into one ring.
    const GAP = 0.16
    const usable = 2 * Math.PI - GAP * ordered.length

    const laid: Array<{ edge: (typeof found)[number]; x: number; y: number; degrees: number }> = []
    const legend: Array<{ type: string; count: number; midAngle: number }> = []
    let cursor = -Math.PI / 2

    for (const [type, members] of ordered) {
      const span = (members.length / total) * usable
      members.forEach((edge, index) => {
        // Centre each member in its own slot inside the sector.
        const angle = cursor + (span * (index + 0.5)) / members.length
        laid.push({ edge, x: Math.cos(angle) * RADIUS, y: Math.sin(angle) * RADIUS, degrees: (angle * 180) / Math.PI })
      })
      legend.push({ type, count: members.length, midAngle: cursor + span / 2 })
      cursor += span + GAP
    }
    return { positioned: laid, groups: legend }
  }, [found])

  // In the order they are drawn, so the one highlighted is the one described.
  const edges = useMemo(() => positioned.map((p) => p.edge), [positioned])

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (edges.length === 0) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault()
      setActive((i) => (i + 1) % edges.length)
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault()
      setActive((i) => (i - 1 + edges.length) % edges.length)
    } else if (event.key === 'Enter' && edges[active]) {
      event.preventDefault()
      recenter(edges[active].node)
    } else if (event.key === 'Backspace' && trail.length > 1) {
      event.preventDefault()
      recenter(trail[trail.length - 2])
    }
  }

  // Nothing to inspect once the graph has been read and found unreadable or
  // empty: the graph panel says why, and takes the full width.
  const settledEmpty = !loading && (unreadable || edges.length === 0)
  const sources = new Set(edges.map((edge) => edge.provider)).size

  return (
    <>
      {loading ? (
        <StripSkeleton items={3} />
      ) : !settledEmpty ? (
        <Strip metrics={[
          { label: 'Connections', value: edges.length, kind: 'count' },
          { label: 'Kinds of relationship', value: groups.length, kind: 'count' },
          { label: 'Sources', value: sources, kind: 'count', title: 'Providers that asserted these relationships' },
        ]} />
      ) : null}

      {/* Breadcrumb trail: exploration history, always reversible. */}
      {trail.length > 1 && (
        <Toolbar>
          <nav aria-label="Exploration trail" style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--d-1)', alignItems: 'center' }}>
            {trail.map((node, index) => {
              const current = index === trail.length - 1
              return (
                <span key={`${node.id}-${index}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--d-1)' }}>
                  {index > 0 && <span className="sys-meta" aria-hidden>›</span>}
                  <button
                    type="button"
                    className={current ? 'sys-btn sys-btn--xs' : 'sys-btn sys-btn--ghost sys-btn--xs'}
                    aria-current={current ? 'location' : undefined}
                    onClick={() => recenter(node)}
                  >
                    {entityName(node.label)}
                  </button>
                </span>
              )
            })}
          </nav>
        </Toolbar>
      )}

      {/* The same frame as the graph workspace: the drawing at two thirds. */}
      <div className="gw-grid">
        {/* The graph */}
        <Panel title="Graph" subtitle={slice ? entityName(slice.center.label) : undefined}>
          {slice?.status === 'partial' && (
            <p className="sys-empty" role="status" style={{ marginBottom: 'var(--d-3)' }}>
              Some relationship sources did not answer, so this view may be missing connections.
            </p>
          )}
          {loading ? (
            <WorkBoot
              compact
              label="Tracing connections"
              hint="Walking asserted relationships outward from this entity"
            />
          ) : unreadable ? (
            <StateBlock
              state="unavailable"
              title="The graph could not be read"
              detail="The relationship sources did not answer, so this is not a finding that there are no connections. Try again in a moment."
            >
              <div>
                <button type="button" className="sys-btn" onClick={() => setAttempt((n) => n + 1)}>
                  Try again
                </button>
              </div>
            </StateBlock>
          ) : edges.length === 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 'var(--d-2)' }}>
              <p className="sys-empty">
                No connections are recorded for {slice ? entityName(slice.center.label) : nodeId}. It is in the graph, but no
                provider has asserted a relationship for it yet. Open a company to explore a fuller one.
              </p>
              <Link href="/terminal/graph/explore?node=company:NVDA&label=NVDA" className="sys-btn">
                Explore NVDA
              </Link>
            </div>
          ) : (
            <svg
              ref={svgRef}
              viewBox={`${-FRAME} ${-FRAME} ${FRAME * 2} ${FRAME * 2}`}
              role="application"
              aria-label={`Knowledge graph centered on ${slice?.center.label}`}
              tabIndex={0}
              onKeyDown={onKeyDown}
              style={{ width: '100%', height: 'auto', maxHeight: 620, outline: 'none' }}
            >
              {/* Edges first so nodes paint above them */}
              {positioned.map(({ edge, x, y }, index) => (
                <line
                  key={`line-${edge.node.id}-${index}`}
                  x1={0} y1={0} x2={x} y2={y}
                  stroke={index === active ? 'var(--accent)' : 'var(--rule-strong)'}
                  strokeWidth={index === active ? 1.5 : 1}
                />
              ))}

              {/* Each family of links is named on its own lines, inside the ring:
                  the grouping is only useful if it is named. */}
              {groups.length > 1 && groups.map((group) => (
                <SpokeLabel
                  key={`sector-${group.type}`}
                  text={`${EDGE_LABELS[group.type] ?? group.type} ${group.count}`}
                  degrees={(group.midAngle * 180) / Math.PI}
                  gap={58}
                  quiet
                />
              ))}

              {/* Center */}
              <circle r={NODE_R + 3} fill={nodeColor(slice?.center.type ?? 'company')} />
              <text
                y={24} textAnchor="middle" fontSize={13} fontWeight={600} fill="var(--ink)"
                stroke="var(--p-panel)" strokeWidth={4} paintOrder="stroke"
              >
                {slice ? entityName(slice.center.label) : null}
              </text>

              {/* Neighbours */}
              {positioned.map(({ edge, x, y, degrees }, index) => {
                const isActive = index === active
                return (
                  <g
                    key={`${edge.node.id}-${index}`}
                    transform={`translate(${x}, ${y})`}
                    onClick={() => recenter(edge.node)}
                    onMouseEnter={() => setActive(index)}
                    style={{ cursor: 'pointer' }}
                    role="button"
                    aria-label={`${edge.node.label} — ${edge.types.map((t) => edgeRole(t, edge.node.type)).join(', ')}`}
                  >
                    <circle
                      r={isActive ? NODE_R + 2 : NODE_R}
                      fill={nodeColor(edge.node.type)}
                      opacity={isActive ? 1 : 0.85}
                    />
                    <SpokeLabel text={edge.node.label} degrees={degrees} gap={NODE_R + 5} strong={isActive} room={NAME_ROOM} />
                  </g>
                )
              })}
            </svg>
          )}
          <p className="u-meta" style={{ margin: 'var(--d-2) 0 0' }}>
            ↑↓ move · ↵ re-center · ⌫ back · click any node to explore
          </p>
        </Panel>

        {/* Inspector: what the selected edge asserts, and who says so */}
        {settledEmpty ? null : (
        <Panel title="Relationship">
          {edges[active] ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--d-3)' }}>
              <div>
                <p className="sys-label" style={{ margin: '0 0 4px' }}>Entity</p>
                <p style={{ margin: 0, fontSize: 'var(--t-value)', fontWeight: 600 }}>{entityName(edges[active].node.label)}</p>
                <p style={{ margin: 0, fontSize: 'var(--t-small)', color: 'var(--ink-faint)' }}>{plainWords(edges[active].node.type)}</p>
              </div>
              <div>
                <p className="sys-label" style={{ margin: '0 0 4px' }}>Connection</p>
                <p style={{ margin: 0, fontSize: 'var(--t-body)', color: 'var(--ink)' }}>
                  {edges[active].types.map((t) => edgeRole(t, edges[active].node.type)).join(' · ')}
                </p>
              </div>
              <div>
                <p className="sys-label" style={{ margin: '0 0 4px' }}>Source</p>
                <p className="num u-note" style={{ margin: 0 }}>
                  {sourceName(edges[active].provider)} · confidence <Value value={edges[active].confidence} kind="share" digits={2} />
                </p>
              </div>
              <div style={{ display: 'flex', gap: 'var(--d-2)', flexWrap: 'wrap' }}>
                <button type="button" className="sys-btn" onClick={() => recenter(edges[active].node)}>
                  Explore
                </button>
                {edges[active].node.route?.startsWith('/company/') && (
                  <Link href={edges[active].node.route!} className="sys-btn sys-btn--ghost">
                    Open report
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <p className="sys-empty">
              Select a node to see what connects it and which provider asserted the link.
            </p>
          )}

          {(slice?.findings.length ?? 0) > 0 && (
            <div className="hairline-top" style={{ marginTop: 'var(--d-3)', paddingTop: 'var(--d-3)' }}>
              <p className="sys-label" style={{ margin: '0 0 var(--d-2)' }}>From filings</p>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {slice!.findings.slice(0, 4).map((finding) => (
                  <li key={finding.id} className="u-note">
                    {finding.text}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>
        )}
      </div>
    </>
  )
}

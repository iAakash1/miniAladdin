/* ============================================================
   Knowledge client — typed access to /api/knowledge/{ticker}.

   The backend merges SEC + Wikidata into one deduplicated graph; this
   module only types and fetches it, then adapts graph members into
   Intelligence OS entities so the ecosystem participates in ⌘K, Related
   and every future surface without page-specific logic.
   ============================================================ */

import type { Entity } from './intelligence/entities'

export interface EcosystemMember {
  id: string
  label: string
  type: string
  route: string | null
  edges: string[]
  confidence: number
  provider: string
}

export interface EcosystemGroup {
  key: string
  label: string
  members: EcosystemMember[]
}

export interface KnowledgeTimelineEvent {
  id: string
  date: string
  kind: string
  title: string
  detail: string | null
  tone: 'pos' | 'neg' | 'neutral'
  source: { provider: string; title: string; url: string | null; document_type: string | null } | null
}

export interface KnowledgeFinding {
  id: string
  label: string
  text: string
  tone: 'pos' | 'neg' | 'neutral'
  evidence: Array<{
    id: string
    excerpt: string
    doc_section: string | null
    source: { provider: string; title: string; url: string | null; published_at: string | null }
  }>
}

export interface KnowledgeClaim {
  id: string
  statement: string
  confidence: number
  evidence: Array<{
    id: string
    excerpt: string
    source: { provider: string; title: string; url: string | null }
  }>
}

/** What one source did for this company. `empty` means it answered and had
 *  nothing; `unavailable` means it could not be asked. Only the first is a
 *  statement about the company. */
export type KnowledgeSourceState = 'ok' | 'empty' | 'unavailable'

/** `complete`: every source answered. `partial`: at least one could not be
 *  asked. `unavailable`: none could, so an empty ecosystem says nothing. */
export type KnowledgeStatus = 'complete' | 'partial' | 'unavailable'

export interface CompanyKnowledge {
  symbol: string
  ecosystem: EcosystemGroup[]
  claims: KnowledgeClaim[]
  timeline: KnowledgeTimelineEvent[]
  findings: KnowledgeFinding[]
  graph: { nodes: number; edges: number; providers: string[] }
  /** Absent from an older backend, which is read as `complete` - the only
   *  thing it could ever have meant. */
  status?: KnowledgeStatus
  sources?: Record<string, KnowledgeSourceState>
}

const SOURCE_NAME: Record<string, string> = {
  sec: 'SEC EDGAR',
  wikidata: 'Wikidata',
  research: 'web research',
  openfigi: 'OpenFIGI',
}

/** The sources that could not be asked, in the reader's words. */
export function unavailableSources(knowledge: Pick<CompanyKnowledge, 'sources'>): string[] {
  return Object.entries(knowledge.sources ?? {})
    .filter(([, state]) => state === 'unavailable')
    .map(([name]) => SOURCE_NAME[name] ?? name)
}

/** Human labels for edge types — the graph's vocabulary, shown as roles. */
export const EDGE_LABELS: Record<string, string> = {
  ceo_of: 'CEO',
  founded: 'Founder',
  board_member_of: 'Board',
  parent_of: 'Subsidiary',
  subsidiary_of: 'Parent',
  owns: 'Owner',
  acquired: 'Acquired',
  competes_with: 'Competitor',
  belongs_to: 'Group',
  headquartered_in: 'Location',
  listed_on: 'Exchange',
  produces: 'Product',
  supplies: 'Supplier',
}

/** The same edges as a phrase that reads on to the other entity: [from the
 *  source, from the target]. "Apple · Parent of · Beats", and from the other
 *  end "Beats · Subsidiary of · Apple". A role alone reads backwards there.
 *
 *  The phrase follows the direction an edge is stored in, not its name. The
 *  vendor stores "parent organization" as subsidiary_of from the parent to the
 *  company, and "owned by" as owns from the company to its owner, so both read
 *  the other way round from their names. "Part of" holds for an industry and
 *  for an index or group alike. */
const EDGE_PHRASES: Record<string, [source: string, target: string]> = {
  ceo_of: ['CEO of', 'Led by'],
  founded: ['Founder of', 'Founded by'],
  board_member_of: ['On the board of', 'Has on its board'],
  parent_of: ['Parent of', 'Subsidiary of'],
  subsidiary_of: ['Parent of', 'Subsidiary of'],
  owns: ['Owned by', 'Owns'],
  acquired: ['Acquired', 'Acquired by'],
  competes_with: ['Competes with', 'Competes with'],
  belongs_to: ['Part of', 'Includes'],
  headquartered_in: ['Based in', 'Home to'],
  listed_on: ['Listed on', 'Lists'],
  produces: ['Makes', 'Made by'],
  supplies: ['Supplies', 'Supplied by'],
}

/** The role of the entity at the other end of an edge, where its type is
 *  known. "Belongs to" joins a company to its industry and to any wider group
 *  it is part of, an index or "Big Tech"; only the first is an industry. */
export function edgeRole(type: string, otherType?: string | null): string {
  if (type === 'belongs_to' && otherType === 'industry') return 'Industry'
  const words = type.replace(/_/g, ' ')
  return EDGE_LABELS[type] ?? words.charAt(0).toUpperCase() + words.slice(1)
}

export function edgePhrase(type: string, fromSource = true): string {
  const phrase = EDGE_PHRASES[type]
  if (phrase) return phrase[fromSource ? 0 : 1]
  const words = type.replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** The ecosystem, or null when the request itself failed. Null is "could not
 *  ask", never "nothing found": a company with an empty ecosystem comes back as
 *  an object with `status: 'complete'` and empty lists. Analysis never depends
 *  on this call, which is why a failure is reported as null rather than thrown. */
export async function fetchKnowledge(ticker: string): Promise<CompanyKnowledge | null> {
  try {
    const res = await fetch(`/api/knowledge/${encodeURIComponent(ticker)}`)
    if (!res.ok) return null
    return (await res.json()) as CompanyKnowledge
  } catch {
    return null
  }
}

/** Graph members → Intelligence OS entities. Only addressable members
 *  (those with a route) become navigable entities; the rest stay as
 *  context on the page rather than becoming dead-end search results. */
export function knowledgeEntities(knowledge: CompanyKnowledge): Entity[] {
  const out: Entity[] = []
  for (const group of knowledge.ecosystem) {
    for (const member of group.members) {
      // Non-addressable members still explore in the graph rather than
      // becoming dead ends.
      const route = member.route ?? `/terminal/graph/explore?node=${encodeURIComponent(member.id)}&label=${encodeURIComponent(member.label)}`
      out.push({
        id: member.id,
        type: 'company',
        title: member.label,
        subtitle: `${group.label} · ${knowledge.symbol}`,
        route,
        keywords: [member.label.toLowerCase()],
        relationships: [`company:${knowledge.symbol}`],
      })
    }
  }
  return out
}

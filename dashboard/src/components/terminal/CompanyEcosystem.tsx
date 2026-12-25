'use client'

import Link from 'next/link'
import { useEffect, useState, type ReactNode } from 'react'

import Skeleton from '@/components/ui/Skeleton'
import { Panel, Status } from '@/components/system'
import { edgeRole, fetchKnowledge, unavailableSources, type CompanyKnowledge, type KnowledgeClaim } from '@/lib/knowledge'
import { formLabel } from '@/lib/filings'
import { sourceName } from '@/lib/sources'
import { entityName } from '@/lib/text'

/** "Founder" → "Founders", "Subsidiary" → "Subsidiaries". */
function plural(word: string): string {
  if (/[^aeiou]y$/i.test(word)) return `${word.slice(0, -1)}ies`
  if (/(s|x|ch|sh)$/i.test(word)) return `${word}es`
  return `${word}s`
}

/** "Title | Publisher" or "Title - Publisher" split in two; a title without
 *  a publisher tail is returned whole. */
export function splitTitle(raw: string): { title: string; publisher: string | null } {
  const m = raw.trim().match(/^(.+?)\s+[|\u2013-]\s+([^|\u2013]{2,40})$/)
  return m ? { title: m[1].trim(), publisher: m[2].trim() } : { title: raw.trim(), publisher: null }
}

/**
 * A sentence lifted from a web page, without what came with it: the page's
 * own title repeated in front, markdown heading marks, runs of whitespace.
 */
export function cleanSentence(statement: string, pageTitle = ''): string {
  let text = statement.replace(/\s+/g, ' ').trim()
  const title = pageTitle.replace(/\s+/g, ' ').trim()
  if (title && text.startsWith(title)) text = text.slice(title.length).trim()
  text = text.replace(/(^|\s)#{1,6}\s+/g, '$1').replace(/^[\s|:\u2013-]+/, '').trim()
  // Page furniture rather than a sentence: navigation trails joined with
  // bars, reading-time bylines, fragments too short to say anything.
  const bars = (text.match(/\s\|\s|\|$/g) ?? []).length
  if (bars >= 2 || /\b\d+\s+min read\b/i.test(text) || text.length < 24) return ''
  return text
}

/** The claims grouped under the page each came from, in first-seen order, so
 *  a page's link is shown once rather than under every sentence it gave. */
export function byArticle(claims: KnowledgeClaim[]) {
  const groups = new Map<string, { key: string; title: string; publisher: string | null; url: string | null; sentences: string[] }>()
  for (const claim of claims) {
    const source = claim.evidence[0]?.source
    const key = source?.url || source?.title || claim.id
    const text = cleanSentence(claim.statement, source?.title)
    if (!text) continue
    const group = groups.get(key) ?? { key, ...splitTitle(source?.title || 'Unattributed page'), url: source?.url ?? null, sentences: [] }
    group.sentences.push(text)
    groups.set(key, group)
  }
  return [...groups.values()]
}

/**
 * Company ecosystem — leadership, corporate structure, products, industry
 * and the SEC-grounded filing timeline. Every row comes from the merged
 * knowledge graph (SEC + Wikidata, deduplicated backend-side); this
 * component renders and cites, it computes nothing.
 *
 * Loads independently of the report so a slow encyclopedic lookup never
 * delays the verdict, and renders nothing at all when no provider had
 * anything to say.
 */
export default function CompanyEcosystem({ ticker, actions }: { ticker: string; actions?: ReactNode }) {
  // Settled result tagged with the ticker it describes. Loading is derived
  // from that tag rather than flipped at the top of the effect: no
  // synchronous setState during an effect body, and a slow response for a
  // previous ticker cannot overwrite the current one.
  const [settled, setSettled] = useState<{ ticker: string; data: CompanyKnowledge | null } | null>(null)
  const state = settled === null || settled.ticker !== ticker
    ? ({ status: 'loading' } as const)
    : ({ status: 'ready', data: settled.data } as const)

  useEffect(() => {
    let alive = true
    fetchKnowledge(ticker).then((data) => {
      if (alive) setSettled({ ticker, data })
    })
    return () => {
      alive = false
    }
  }, [ticker])

  if (state.status === 'loading') {
    return (
      <Panel title="Ecosystem" actions={actions}>
        <Skeleton height={120} />
      </Panel>
    )
  }

  const data = state.data
  // A failed request and a source outage are not "nothing to say". They used to
  // return null here, so the panel simply was not there and the reader could not
  // tell an unknown company from a lookup that never ran.
  if (!data || data.status === 'unavailable') {
    return (
      <Panel title="Ecosystem" actions={actions}>
        <p className="sys-state__detail" role="status">
          <Status state="unavailable" label="Not loaded" />{' '}
          The ecosystem sources did not answer, so nothing is shown for {ticker}. This is not a finding that it has none; reload to try again.
        </p>
      </Panel>
    )
  }
  const down = unavailableSources(data)
  const articles = byArticle(data.claims)
  if (data.ecosystem.length === 0 && data.timeline.length === 0 && data.findings.length === 0 && data.claims.length === 0) {
    // On its own tab an empty answer is said, so the tab is not a blank page.
    return actions ? (
      <Panel title="Ecosystem" actions={actions}>
        <p className="sys-state__detail">No source recorded relationships for {ticker}.</p>
      </Panel>
    ) : null
  }

  return (
    <Panel
      title="Ecosystem"
      actions={actions}
      subtitle={`${data.graph.nodes} entities · ${data.graph.edges} relationships · ${data.graph.providers.map((p) => sourceName(p)).join(' · ') || 'no sources'}`}
    >
      {down.length > 0 && (
        <p className="sys-state__detail eco-partial" role="status">
          <Status state="warning" label="Partial" />{' '}
          {down.join(' and ')} did not answer, so this view may be missing relationships it would otherwise show.
        </p>
      )}

      {data.ecosystem.length > 0 && (
        <div className="eco-groups">
          {data.ecosystem.map((group) => {
            const roles = group.members.map((member) => [...new Set(member.edges.map((edge) => edgeRole(edge, member.type)))].join(' · '))
            // A role every member shares is said once, beside the group's
            // name, instead of on each of thirty chips.
            const shared = roles.length > 1 && roles.every((r) => r && r === roles[0]) ? roles[0] : null
            const note = shared && !group.label.toLowerCase().includes(shared.toLowerCase()) ? plural(shared) : null
            return (
              <div key={group.key} className="eco-group">
                <p className="eco-group__head">
                  <span className="eco-group__name">{group.label}</span>
                  <span className="sys-num">{group.members.length}</span>
                  {note ? <span className="eco-group__note">{note}</span> : null}
                </p>
                <div className="eco-chips">
                  {group.members.map((member, i) => {
                    const content = (
                      <>
                        {entityName(member.label)}
                        {shared ? null : <span className="eco-chip__role">{roles[i]}</span>}
                      </>
                    )
                    // A member with a page is a link; one without is a name, not a
                    // button that does nothing.
                    return member.route ? (
                      <Link key={member.id} href={member.route} className="sys-btn sys-btn--xs">
                        {content}
                      </Link>
                    ) : (
                      <span key={member.id} className="eco-chip">
                        {content}
                      </span>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {data.findings.length > 0 && (
        <details className="disclosure eco-fold">
          <summary>
            <span className="eco-fold__title">Reported financials from SEC filings</span>
            <span className="sys-num">{data.findings.length}</span>
          </summary>
          <ul className="eco-findings">
            {data.findings.map((finding) => (
              <li key={finding.id} data-tone={finding.tone}>
                <span>{finding.text}</span>
                {finding.evidence[0]?.source.url ? (
                  <a className="eco-src" href={finding.evidence[0].source.url} target="_blank" rel="noopener noreferrer">source</a>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      )}

      {articles.length > 0 && (
        <details className="disclosure eco-fold">
          <summary>
            <span className="eco-fold__title">Web research</span>
            <span className="sys-num">{articles.reduce((n, a) => n + a.sentences.length, 0)}</span>
            <span className="eco-fold__note">
              sentences from {articles.length} {articles.length === 1 ? 'article' : 'articles'}, each under the page it came from
            </span>
          </summary>
          <div className="eco-articles">
            {articles.map((article) => (
              <div key={article.key} className="eco-article">
                <p className="eco-article__head">
                  {article.url ? (
                    <a href={article.url} target="_blank" rel="noopener noreferrer">{article.title}</a>
                  ) : (
                    <span>{article.title}</span>
                  )}
                  {article.publisher ? <span className="eco-article__pub">{article.publisher}</span> : null}
                </p>
                <ul>
                  {article.sentences.map((sentence, i) => <li key={i}>{sentence}</li>)}
                </ul>
              </div>
            ))}
          </div>
        </details>
      )}

      {data.timeline.length > 0 && (
        <details className="disclosure eco-fold">
          <summary>
            <span className="eco-fold__title">Filing timeline</span>
            <span className="sys-num">{data.timeline.length}</span>
          </summary>
          <ul className="eco-timeline">
            {data.timeline.map((event) => (
              <li key={event.id}>
                <span className="sys-num">{event.date}</span>
                <span className="eco-timeline__title">{event.title.replace(/^(\S+) filed$/, (_, form: string) => `${formLabel(form)} filed`)}</span>
                <span className="eco-timeline__detail">{event.detail}</span>
                {event.source?.url ? (
                  <a className="eco-src" href={event.source.url} target="_blank" rel="noopener noreferrer">view</a>
                ) : <span />}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  )
}

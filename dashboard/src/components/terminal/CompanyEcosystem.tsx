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

/**
 * True when a name reads like the site at `url`: "Reuters" for reuters.com,
 * or by its initials, "The New York Times" for nytimes.com and "The Wall
 * Street Journal" for wsj.com.
 */
function namesHost(name: string, url: string): boolean {
  let host = ''
  try { host = new URL(url).hostname.replace(/^www\./, '').toLowerCase() } catch { return false }
  const compact = name.toLowerCase().replace(/[^a-z0-9]/g, '')
  const site = host.split('.')[0]
  const initials = name.toLowerCase().split(/\s+/)
    .filter((w) => /^[a-z]/.test(w) && !['the', 'of', 'and'].includes(w))
    .map((w) => w[0]).join('')
  return compact.length > 1 && (
    host.replace(/[^a-z0-9]/g, '').includes(compact)
    || compact.includes(site)
    || (initials.length > 1 && site.startsWith(initials))
  )
}

/**
 * "Title | Publisher" or "Title - Publisher" split in two, at the last
 * separator, so a headline with a dash of its own keeps it. A dash is also
 * how headlines run on ("Apple - the next decade"), so with the page's
 * address at hand a dash tail counts as the publisher only when it names
 * that site. A title without a publisher tail is returned whole.
 */
export function splitTitle(raw: string, url?: string | null): { title: string; publisher: string | null } {
  const text = raw.trim()
  const m = text.match(/^(.+)\s+([|\u2013-])\s+([^|\u2013]{2,40})$/)
  if (!m) return { title: text, publisher: null }
  if (m[2] !== '|' && url && !namesHost(m[3], url)) return { title: text, publisher: null }
  return { title: m[1].trim(), publisher: m[3].trim() }
}

/** Ends like a sentence: a full stop, question or exclamation mark, or an ellipsis, perhaps inside a quote. */
const ENDS = /[.!?\u2026]["\u201d')\]]?$/

/**
 * One line of a page that is its furniture rather than its prose: a heading
 * (marked, or in title case with no full stop), the page's own title or
 * publisher, a byline, a date, a label of a few words.
 */
function isFurniture(line: string, title: string, headline: string, publisher: string | null): boolean {
  const text = line.trim()
  if (!text || /^#{1,6}\s/.test(text)) return true
  if (text === title || text === headline || text === publisher) return true
  const words = text.split(/\s+/)
  if (ENDS.test(text)) return false
  if (words.length < 6) return true
  return words.filter((w) => /^[A-Z0-9$(]/.test(w)).length / words.length > 0.6
}

/**
 * A sentence lifted from a web page, without what came with it: the page's
 * headings, title, byline and dates on lines of their own, its title repeated
 * in front, markdown marks, a shouted label or a price quote leading in, and
 * invisible characters. A sentence the page cut short ends with an ellipsis.
 */
export function cleanSentence(statement: string, pageTitle = ''): string {
  const title = pageTitle.replace(/\s+/g, ' ').trim()
  const { title: headline, publisher } = splitTitle(title)
  const lines = statement
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  let text = lines
    // A line that stops short of a full stop while the next one starts a
    // sentence is a label ("DEEP DIVE 10,000+ word research report").
    .filter((line, i) => !isFurniture(line, title, headline, publisher)
      && (i === lines.length - 1 || ENDS.test(line) || !/^[A-Z]/.test(lines[i + 1])))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (title && text.startsWith(title)) text = text.slice(title.length).trim()
  text = text
    .replace(/(^|\s)#{1,6}\s+/g, '$1')
    .replace(/^[\s|:\u2013-]+/, '')
    // A shouted kicker ("DEEP DIVE") goes only when a sentence starts after
    // it. Its words are long ones: "AMD CEO Lisa Su said..." and "SEC EDGAR
    // filings show..." are sentences already.
    .replace(/^(?:[A-Z]{4,}\s+){2,}(?=[A-Z](?:[a-z]|\s))/, '')
    .replace(/^\$[A-Z]{1,5}\s*\([^)]*\)\s*/, '')
    .trim()
  // Page furniture rather than a sentence: navigation trails joined with
  // bars, reading-time bylines, fragments too short to say anything.
  const bars = (text.match(/\s\|\s|\|$/g) ?? []).length
  if (bars >= 2 || /\b\d+\s+min read\b/i.test(text) || text.length < 24) return ''
  return ENDS.test(text) ? text : `${text}\u2026`
}

/** Ends on an abbreviation ("the U.S.", "Apple Inc."), where a sentence splitter wrongly stops. */
const ABBREVIATION = /(?:\b(?:[A-Z]\.){2,}|\b(?:Inc|Corp|Co|Ltd|No|Mr|Ms|Mrs|Dr|St|vs|Jr|Sr)\.)$/

/** The claims grouped under the page each came from, in first-seen order, so
 *  a page's link is shown once rather than under every sentence it gave. */
export function byArticle(claims: KnowledgeClaim[]) {
  const groups = new Map<string, { key: string; title: string; publisher: string | null; url: string | null; sentences: string[] }>()
  for (const claim of claims) {
    const source = claim.evidence[0]?.source
    const key = source?.url || source?.title || claim.id
    const text = cleanSentence(claim.statement, source?.title)
    if (!text) continue
    const group = groups.get(key) ?? { key, ...splitTitle(source?.title || 'Unattributed page', source?.url), url: source?.url ?? null, sentences: [] }
    // A piece whose first word is all lower case was cut from the sentence
    // before it: rejoined when that one stopped on an abbreviation, left out
    // otherwise. "iPhone", "iPad" and "eBay" start sentences of their own.
    if (/^[a-z]+(?=[\s,;:.]|$)/.test(text)) {
      const last = group.sentences.length - 1
      if (last < 0 || !ABBREVIATION.test(group.sentences[last])) continue
      group.sentences[last] = `${group.sentences[last]} ${text}`
    } else {
      group.sentences.push(text)
    }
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
  // An identifier mapping is not a sentence from a web page; it is shown with
  // the company's relationships, and a claim it cannot be read from stays here.
  const identifiers = data.claims.flatMap((claim) => {
    const figi = claim.evidence[0]?.source.provider === 'openfigi' ? claim.statement.match(/\bcomposite FIGI ([A-Z0-9]{12})\b/)?.[1] : undefined
    return figi ? [{ id: claim.id, figi, url: claim.evidence[0]?.source.url ?? null }] : []
  })
  const articles = byArticle(data.claims.filter((claim) => !identifiers.some((i) => i.id === claim.id)))
  const sentences = articles.reduce((n, a) => n + a.sentences.length, 0)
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

      {(data.ecosystem.length > 0 || identifiers.length > 0) && (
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
          {identifiers.length > 0 && (
            <div className="eco-group">
              <p className="eco-group__head">
                <span className="eco-group__name">Identifiers</span>
                <span className="sys-num">{identifiers.length}</span>
                <span className="eco-group__note">from {sourceName('openfigi')}</span>
              </p>
              <div className="eco-chips">
                {identifiers.map((i) => (
                  <span key={i.id} className="eco-chip">
                    Composite FIGI <span className="sys-mono">{i.figi}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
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
            <span className="sys-num">{sentences}</span>
            <span className="eco-fold__note">
              {sentences === 1 ? 'sentence' : 'sentences'} from {articles.length} {articles.length === 1 ? 'page' : 'pages'}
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

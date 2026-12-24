'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

import { Panel } from '@/components/system'
import { timeAgo } from '@/lib/format'
import { readResource } from '@/lib/resource'
import type { NewsItem, NewsResponse } from '@/lib/types'

/**
 * Market headlines from the public news feeds, as ruled lines in a panel:
 * headline, source and age. No publisher photos: they are the only colour on a page
 * where colour is kept for data, and they say nothing the headline does not.
 *
 * `lines` is the public page's version: numbered in its margin and set larger,
 * with no section heading of its own.
 */
export default function MarketNews({ count = 5, lines = false, stacked = false }: {
  count?: number
  lines?: boolean
  /** A narrow column: the source and age go under the headline. */
  stacked?: boolean
}) {
  const [answer, setAnswer] = useState<{ items?: NewsItem[]; error?: string } | null>(null)

  useEffect(() => {
    let alive = true
    readResource<NewsResponse>(`/api/news?pageSize=${count + 3}`, 'snapshot')
      .then((d) => { if (alive) setAnswer({ items: d.items ?? [] }) })
      .catch((e: Error) => { if (alive) setAnswer({ error: e.message }) })
    return () => { alive = false }
  }, [count])

  const items = (answer?.items ?? []).slice(0, count)
  const silent = Boolean(answer && (answer.error || !items.length))
  const ln = lines ? ' ln' : ''

  const list = (
    <ul className={lines ? 'wire' : `wire wire--dense${stacked ? ' wire--stack' : ''}`} aria-busy={answer === null}>
      {(answer === null ? Array.from({ length: count }, () => null) : items).map((n, i) => (
        <li key={n?.id ?? i}>
          {n ? (
            <a className={`wire__line${ln}`} href={n.url} target="_blank" rel="noreferrer">
              <span className="wire__title">{n.title}</span>
              <span className="wire__source">{n.source}</span>
              <span className="wire__when">{n.publishedAt ? timeAgo(n.publishedAt) : ''}</span>
            </a>
          ) : (
            <span className={`wire__line${ln}`} aria-hidden><span className="sys-skeleton" style={{ width: `${72 - i * 6}%`, height: lines ? 16 : 12 }} /></span>
          )}
        </li>
      ))}
    </ul>
  )

  if (lines) {
    if (silent) return <p className="lp-note">The news feeds did not answer just now. News about one company is still read inside each run.</p>
    return (
      <>
        {list}
        <Link className="wire__more" href="/news">All news</Link>
      </>
    )
  }

  return (
    <Panel
      title="Market news"
      subtitle="From public news feeds"
      actions={<Link className="sys-meta sys-meta--strong" href="/news">All news →</Link>}
      flush={!silent}
    >
      {silent
        ? <p className="sys-empty">The news feeds did not answer just now. News about each company is still read inside its research run.</p>
        : list}
    </Panel>
  )
}

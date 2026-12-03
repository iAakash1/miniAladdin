'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

import { StateBlock } from '@/components/system'
import Thumb from '@/components/visual/Thumb'
import { timeAgo } from '@/lib/format'
import { readResource } from '@/lib/resource'
import type { NewsItem, NewsResponse } from '@/lib/types'

/**
 * Market headlines from the aggregated public feeds, with publisher images.
 * `lines` draws them as plain ruled lines, headline, source and age, which is
 * what the public page shows.
 */
export default function MarketNews({ count = 5, lines = false }: { count?: number; lines?: boolean }) {
  const [answer, setAnswer] = useState<{ items?: NewsItem[]; error?: string } | null>(null)

  useEffect(() => {
    let alive = true
    readResource<NewsResponse>(`/api/news?pageSize=${count + 3}`, 'snapshot')
      .then((d) => { if (alive) setAnswer({ items: d.items ?? [] }) })
      .catch((e: Error) => { if (alive) setAnswer({ error: e.message }) })
    return () => { alive = false }
  }, [count])

  const items = (answer?.items ?? []).slice(0, count)

  if (lines) {
    if (answer && (answer.error || !items.length)) {
      return <p className="lp-note">The news feeds did not answer just now. News about one company is still read inside each run.</p>
    }
    return (
      <>
        <ul className="wire" aria-busy={answer === null}>
          {(answer === null ? Array.from({ length: count }, () => null) : items).map((n, i) => (
            <li key={n?.id ?? i}>
              {n ? (
                <a className="wire__line ln" href={n.url} target="_blank" rel="noreferrer">
                  <span className="wire__title">{n.title}</span>
                  <span className="wire__source">{n.source}</span>
                  <span className="wire__when">{n.publishedAt ? timeAgo(n.publishedAt) : ''}</span>
                </a>
              ) : (
                <span className="wire__line ln" aria-hidden><span className="sys-skeleton" style={{ width: `${72 - i * 6}%`, height: 16 }} /></span>
              )}
            </li>
          ))}
        </ul>
        <Link className="wire__more" href="/news">All news</Link>
      </>
    )
  }

  // Lead with a story that carries its own image, when one does.
  const leadIndex = Math.max(0, items.findIndex((i) => i.image && /^https:/i.test(i.image)))
  const lead = items[leadIndex]
  // Without a publisher image the lead is set as type. A 16:9 frame holding
  // only a feed's favicon is an empty rectangle, not a picture.
  const leadPictured = Boolean(lead?.image && /^https:/i.test(lead.image))
  const rest = items.filter((_, i) => i !== leadIndex).slice(0, 4)

  return (
    <section className="sys-panel home-news" aria-label="Market news">
      <header className="sys-panel-head">
        <div className="sys-panel-head__title">
          <h2 className="sys-panel-title">Market news</h2>
          <span className="sys-panel-sub">aggregated from public financial feeds</span>
        </div>
        <Link className="cw-more" href="/news">All news</Link>
      </header>
      {answer === null ? (
        <StateBlock state="waking" title="Loading market news" />
      ) : answer.error || !lead ? (
        <StateBlock state="unavailable" title="Market news is unavailable" detail="The public feeds did not answer. Company-specific news is still read inside each research run." />
      ) : (
        <div className="home-news__body" data-lead={leadPictured ? 'pictured' : 'type'}>
          <a className="home-news__lead" href={lead.url} target="_blank" rel="noreferrer">
            {leadPictured ? (
              <Thumb src={lead.image} source={lead.source} url={lead.url} width="100%" ratio="16 / 9" />
            ) : null}
            <span className="home-news__meta">{lead.source}{lead.publishedAt ? ` · ${timeAgo(lead.publishedAt)}` : ''}</span>
            <span className="home-news__title home-news__title--lead">{lead.title}</span>
            {!leadPictured && lead.summary && lead.summary !== lead.title ? (
              <span className="home-news__summary">{lead.summary}</span>
            ) : null}
          </a>
          <ul className="home-news__list">
            {rest.map((n) => (
              <li key={n.id}>
                <a href={n.url} target="_blank" rel="noreferrer" className="home-news__item">
                  <Thumb src={n.image} source={n.source} url={n.url} width={88} ratio="16 / 10" />
                  <span className="home-news__text">
                    <span className="home-news__title">{n.title}</span>
                    <span className="home-news__meta">{n.source}{n.publishedAt ? ` · ${timeAgo(n.publishedAt)}` : ''}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

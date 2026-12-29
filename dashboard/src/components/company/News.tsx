'use client'

import { useEffect, useState } from 'react'

import { EmptyLine, Panel, StateBlock } from '@/components/system'
import EntityMark from '@/components/visual/EntityMark'
import Thumb from '@/components/visual/Thumb'
import { timeAgo, fmtSigned } from '@/lib/format'
import { sourceDomain, sourceLabel } from '@/lib/identity'
import { companyNews, spokenList } from '@/lib/news/listings'
import type { Headline, NewsStream } from '@/lib/types'
import { sourceName } from '@/lib/sources'

/** The engine's own headline tone: a count of bullish and bearish words. A
 *  zero means no keyword matched, which is not the same as neutral. */
function KeywordTone({ h }: { h: Headline }) {
  if (!h.score) return null
  return (
    <span
      className="nw-tone"
      data-tone={h.score > 0 ? 'pos' : 'neg'}
      title="Keyword tone from the engine's news factor — bullish and bearish words counted, not a reading of the article"
    >
      keyword tone {fmtSigned(h.score, 2)}
    </span>
  )
}

function Meta({ h }: { h: Headline }) {
  return (
    <span className="nw-meta">
      <EntityMark domain={sourceDomain(h.source, h.url)} label={sourceLabel(h.source, h.url)} size={14} />
      <span className="nw-meta__src">{sourceLabel(h.source, h.url)}</span>
      {h.publishedAt ? <span>{timeAgo(h.publishedAt)}</span> : null}
      {h.author ? <span>by {h.author}</span> : null}
      {h.corroboratedBy.length > 1 ? (
        <span className="nw-corrob" title={`Independently carried by ${h.corroboratedBy.join(', ')}`}>
          carried by {h.corroboratedBy.length} vendors
        </span>
      ) : null}
      {h.sentimentScore !== null && h.sentimentSource ? (
        <span className="nw-vendor" title="Vendor-scored article tone — evidence about tone, not a prediction">
          {h.sentimentLabel ?? h.sentimentScore.toFixed(2)} per {h.sentimentSource}
        </span>
      ) : null}
      <KeywordTone h={h} />
    </span>
  )
}

function Story({ h, lead, linked, pending, noImage, onImageReady, onImageFailed }: {
  h: Headline
  lead?: boolean
  linked: boolean
  /** The lead's headline waits for its picture, so a picture that fails never shows the wrong story first. */
  pending?: boolean
  /** The picture already failed once on this page; it is not tried again. */
  noImage?: boolean
  onImageReady?: () => void
  onImageFailed?: () => void
}) {
  // The lead is chosen for its picture; every other story is text first, with
  // the publisher's picture beside it only when there is one to show.
  const body = lead ? (
    <>
      <Thumb src={h.imageUrl} source={h.source} url={h.url} width="100%" ratio="16 / 9" onReady={onImageReady} onFailed={onImageFailed} />
      <span className="nw-story__text" data-pending={pending ? '' : undefined}>
        <span className="nw-title nw-title--lead">{h.title}</span>
        <Meta h={h} />
      </span>
    </>
  ) : (
    <>
      <span className="nw-story__text">
        <span className="nw-title">{h.title}</span>
        <Meta h={h} />
      </span>
      <Thumb src={noImage ? null : h.imageUrl} source={h.source} url={h.url} width={96} ratio="16 / 10" missing="none" />
    </>
  )
  const cls = lead ? 'nw-story nw-story--lead' : 'nw-story'
  return linked && h.url ? (
    <a className={cls} href={h.url} target="_blank" rel="noopener noreferrer">{body}</a>
  ) : (
    <div className={cls}>{body}</div>
  )
}

/**
 * Company news from the provider fan-out. Publisher images only — a story
 * without one shows its publisher's mark, never a stock photograph.
 */
export default function News({ headlines, stream, status = 'ok', failed = [], isPro, onUpgrade }: {
  headlines: Headline[]
  stream: NewsStream | null
  /** Why the list is empty, when it is. */
  status?: 'ok' | 'no_headlines' | 'unavailable' | 'not_requested'
  failed?: string[]
  isPro: boolean
  onUpgrade: () => void
}) {
  // Publisher pictures fail often (hotlink rules, expired links). A lead whose
  // picture cannot be shown gives its place to the next story that has one.
  const [broken, setBroken] = useState<ReadonlySet<string>>(() => new Set())
  // Pictures that showed, or waited long enough that the headline should not wait longer.
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(() => new Set())
  const { stories, listings } = companyNews(headlines)
  const lead = stories.find((h) => /^https:\/\//i.test(h.imageUrl) && !broken.has(h.imageUrl)) ?? null
  const leadSrc = lead?.imageUrl ?? null
  const reveal = (src: string) => setRevealed((prev) => (prev.has(src) ? prev : new Set(prev).add(src)))
  useEffect(() => {
    if (!leadSrc) return
    // A slow picture keeps loading in its tile; the headline is not held for it.
    const t = window.setTimeout(() => setRevealed((prev) => (prev.has(leadSrc) ? prev : new Set(prev).add(leadSrc))), 1200)
    return () => window.clearTimeout(t)
  }, [leadSrc])
  if (!headlines.length) {
    // Three different facts that used to share one sentence. "No stories"
    // while the news vendors were down told the reader the company was quiet.
    const copy = status === 'unavailable'
      ? {
        title: 'News sources did not answer for this run',
        detail: `${failed.length ? `${failed.join(', ')} could not be reached. ` : ''}This is not a finding that there is no news. The news factor contributes nothing, and is not read as neutral.`,
      }
      : status === 'not_requested'
        ? {
          title: 'News was not requested for this run',
          detail: 'Quick runs skip headlines and the news factor. Run the full analysis to read them.',
        }
        : {
          title: 'No company headlines were returned for this run',
          detail: 'The news factor contributes nothing when there are no stories; it is not read as neutral news.',
        }
    if (status === 'unavailable') {
      return (
        <Panel title="Company news">
          <StateBlock state="unavailable" title={copy.title} detail={copy.detail} />
        </Panel>
      )
    }
    return <EmptyLine label="Company news">{copy.title}. {copy.detail}</EmptyLine>
  }
  const rest = lead ? stories.filter((h) => h !== lead) : stories
  const leadFailed = () => {
    if (!lead) return
    setBroken((prev) => (prev.has(lead.imageUrl) ? prev : new Set(prev).add(lead.imageUrl)))
  }
  // Largest topic first, and the catch-all last whatever its size.
  const categories = Object.entries(stream?.categories ?? {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => Number(a[0] === 'Other') - Number(b[0] === 'Other') || b[1] - a[1])
  const toneBy = stream?.sentiment?.source ? sourceName(stream.sentiment.source) : 'one vendor'

  return (
    <Panel
      title="Company news"
      subtitle={(
        <>
          {stories.length
            ? `${stories.length} ${stories.length === 1 ? 'story' : 'stories'}`
            : listings.length
              ? `${listings.length} package-registry ${listings.length === 1 ? 'listing' : 'listings'}`
              : 'No stories'}
          {stream?.providers.length ? ` from ${spokenList(stream.providers.map((p) => sourceName(p)))}` : ''}
          {stream?.corroborated ? ` · ${stream.corroborated} carried by more than one` : ''}
          {stream?.sentiment?.scored ? ` · tone scored on ${stream.sentiment.scored} by ${toneBy}` : ''}
        </>
      )}
      actions={!isPro ? (
        <button type="button" className="sys-btn sys-btn--ghost sys-btn--xs" onClick={onUpgrade}>Open articles with Pro</button>
      ) : undefined}
      flush
    >
      {stories.length && categories.length ? (
        <p className="nw-cats sys-meta">
          {/* The engine counts topics over everything returned, listings
              included, and an item can fall under more than one; with a total
              beside the counts, the line says both. */}
          {listings.length ? `Topics across all ${headlines.length} items returned, some under more than one: ` : null}
          {categories.map(([label, n], i) => (
            <span key={label}>{i ? ' · ' : ''}{label.toLowerCase()} <b className="sys-num">{n}</b></span>
          ))}
        </p>
      ) : null}
      {stories.length ? (
        <div className={lead ? 'nw-body' : 'nw-body nw-body--single'}>
          {lead ? (
            <Story
              key={lead.imageUrl} h={lead} lead linked={isPro}
              pending={!revealed.has(lead.imageUrl)}
              onImageReady={() => reveal(lead.imageUrl)}
              onImageFailed={leadFailed}
            />
          ) : null}
          <div className="nw-list">
            {rest.map((h) => <Story key={h.url || h.title} h={h} linked={isPro} noImage={broken.has(h.imageUrl)} />)}
          </div>
        </div>
      ) : (
        <p className="sys-empty nw-empty">No company stories came back this run, only the package-registry listings below.</p>
      )}
      {listings.length ? (
        <details className="disclosure nw-listings">
          <summary className="sys-meta">
            {listings.length} package-registry {listings.length === 1 ? 'listing' : 'listings'}
          </summary>
          <p className="wl-note">
            The news vendors returned {listings.length === 1 ? 'this' : 'these'} for the ticker. {listings.length === 1 ? 'It is' : 'They are'} not
            news about the company.
          </p>
          <div className="nw-list">
            {listings.map((h) => <Story key={h.url || h.title} h={h} linked={isPro} />)}
          </div>
        </details>
      ) : null}
    </Panel>
  )
}

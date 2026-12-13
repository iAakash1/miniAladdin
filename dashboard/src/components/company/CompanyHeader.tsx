'use client'

/**
 * What the Workbench head carries for one company: the subtitle line (ticker,
 * venue, sector, website) and the actions at its right (the price and its
 * moves, then Watch, Save, Compare and Paper trade). The company name is the
 * head's own title, so nothing here repeats it.
 */

import Link from 'next/link'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

import Icon from '@/components/shell/Icon'
import { Status } from '@/components/system'
import { saveReport } from '@/lib/persistence'
import { format } from '@/lib/quantity'
import { quoteState, type Quote } from '@/lib/security'
import { emptySnapshot, recentSnapshot, subscribeSymbols } from '@/lib/symbols'
import { venueLabel } from '@/lib/text'
import type { CompanyProfile } from '@/lib/types'
import {
  addTicker, listsContaining, removeTicker, unwatchSymbol, useWatchlists, useWatchlistsStatus, watchSymbol,
} from '@/lib/watchlists'
import { sourceName } from '@/lib/sources'

/** Quote changes arrive in percent units already (−0.80 means −0.80%), and a
 *  session move keeps two decimals: a −0.05% day is not a −0.1% day. */
function signedPct(v: number | null | undefined, digits = 2): string {
  const f = format(v ?? null, 'percent', { digits, signed: true })
  return f.absent ? '—' : `${f.text === '-0.00' ? '0.00' : f.text}%`
}

function WatchControl({ symbol }: { symbol: string }) {
  const lists = useWatchlists()
  const status = useWatchlistsStatus()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const menu = useRef<HTMLDivElement>(null)
  const holding = listsContaining(symbol, lists)
  const watched = holding.length > 0
  const unavailable = status === 'unauthenticated' || status === 'error'
  const several = lists.length > 1

  useEffect(() => {
    if (!open) return undefined
    const close = (e: MouseEvent) => { if (!menu.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    window.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc) }
  }, [open])

  const toggle = async () => {
    if (several) { setOpen((v) => !v); return }
    if (watched) { unwatchSymbol(symbol); return }
    setBusy(true)
    await watchSymbol(symbol)
    setBusy(false)
  }

  return (
    <div className="cw-watch" ref={menu}>
      {/* One list: an on/off, so it says whether it is on. Several lists: a
          menu of them, so it says whether the menu is open. */}
      <button
        type="button"
        className={`sys-btn${several && watched ? ' is-active' : ''}`}
        onClick={() => void toggle()}
        disabled={busy || unavailable || status === 'loading'}
        aria-pressed={several ? undefined : watched}
        aria-haspopup={several ? 'menu' : undefined}
        aria-expanded={several ? open : undefined}
        title={unavailable ? 'Watchlists are unavailable right now' : watched ? `On ${holding.map((l) => l.name).join(', ')}` : 'Add to a watchlist'}
      >
        <Icon name="star" size={14} />
        {watched ? 'Watching' : 'Watch'}
      </button>
      {open ? (
        <div className="cw-menu" role="menu" aria-label="Watchlists">
          {lists.map((l) => {
            const on = l.tickers.includes(symbol)
            return (
              <button
                key={l.id}
                type="button"
                role="menuitemcheckbox"
                aria-checked={on}
                className="cw-menu__item"
                onClick={() => (on ? removeTicker(l.id, symbol) : addTicker(l.id, symbol))}
              >
                <span className="cw-menu__check" aria-hidden>{on ? <Icon name="check" size={12} /> : null}</span>
                <span>{l.name}</span>
                <span className="cw-menu__count">{l.tickers.length}</span>
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

function SaveControl({ historyId }: { historyId: string }) {
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  return (
    <button
      type="button"
      className={`sys-btn${state === 'saved' ? ' is-active' : ''}`}
      disabled={state === 'saving' || state === 'saved'}
      onClick={async () => {
        setState('saving')
        setState((await saveReport(historyId)) ? 'saved' : 'failed')
      }}
      title="Keep this research run in your Research log"
    >
      {state === 'saved' ? 'Saved' : state === 'saving' ? 'Saving…' : state === 'failed' ? 'Retry save' : 'Save report'}
    </button>
  )
}

function siteLabel(p: CompanyProfile | null | undefined): { href: string; label: string } | null {
  const raw = p?.website?.trim()
  if (!raw) return null
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return { href: url.toString(), label: url.hostname.replace(/^www\./, '') }
  } catch {
    return null
  }
}

/** The head's one subtitle line: ticker · venue · sector · website. The
 *  ticker is left out while it is also the title, before the name is known. */
export function CompanySubtitle({ symbol, named, exchange, sector, profile }: {
  symbol: string
  /** Whether the title is the company's name rather than its ticker. */
  named: boolean
  exchange: string | null
  sector: string | null
  /** From the research run; absent until it lands. */
  profile?: CompanyProfile | null
}) {
  const venue = venueLabel(exchange)
  const site = siteLabel(profile)
  const parts = [named ? symbol : null, venue, sector].filter((p): p is string => Boolean(p))
  return (
    <>
      {parts.join(' · ')}
      {site ? (
        <>
          {parts.length ? ' · ' : null}
          <a className="cw-site" href={site.href} target="_blank" rel="noreferrer">
            {site.label}<Icon name="external" size={12} />
          </a>
        </>
      ) : null}
    </>
  )
}

/** The last price and its moves, with where the price came from on hover. */
function QuoteLine({ quote, quoteError }: { quote: Quote | null; quoteError: string | null }) {
  const state = quoteState(quote)
  const c1 = quote?.change_1d ?? null
  const c1w = quote?.change_1w ?? null
  const basis = quote
    ? `${quote.price_basis ?? 'last price'}${quote.as_of ? ` · ${quote.as_of.slice(0, 10)}` : ''}`
    : quoteError ? 'quote unavailable' : 'reading quote…'
  const provenance = quote
    ? [quote.price_basis ?? 'last price', quote.as_of ? quote.as_of.slice(0, 16).replace('T', ' ') : null, sourceName(quote.source)].filter(Boolean).join(' · ')
    : undefined
  return (
    <span className="cw-quote" aria-live="polite">
      <span className="cw-price" title={provenance}>
        {quote?.price !== null && quote?.price !== undefined
          ? <>${format(quote.price, 'currency').text}</>
          : <span className="sys-null">—</span>}
      </span>
      <span className={`sys-num ${c1 === null ? 'sys-null' : c1 >= 0 ? 'sys-pos' : 'sys-neg'}`}>{signedPct(quote?.change_1d, 2)}</span>
      <span className="sys-meta">1D</span>
      <span className={`sys-num ${c1w === null ? 'sys-null' : c1w >= 0 ? 'sys-pos' : 'sys-neg'}`}>{signedPct(quote?.change_1w, 2)}</span>
      <span className="sys-meta">1W</span>
      <span className="sys-meta" title={provenance}>{basis}</span>
      {state === 'stale' ? <Status state="stale" /> : null}
    </span>
  )
}

/** Everything at the right of the head. */
export function CompanyActions({
  symbol, quote, quoteError, historyId, onPaper, paperAvailable,
}: {
  symbol: string
  quote: Quote | null
  quoteError: string | null
  historyId: string | null
  onPaper: () => void
  paperAvailable: boolean
}) {
  const recent = useSyncExternalStore(subscribeSymbols, recentSnapshot, emptySnapshot)
  const against = recent.find((s) => s !== symbol)
  return (
    <>
      <QuoteLine quote={quote} quoteError={quoteError} />
      <WatchControl symbol={symbol} />
      {historyId ? <SaveControl historyId={historyId} /> : null}
      {against ? (
        <Link className="sys-btn" href={`/terminal/compare?a=${encodeURIComponent(symbol)}&b=${encodeURIComponent(against)}`}>
          Compare with {against}
        </Link>
      ) : null}
      {paperAvailable ? (
        <button type="button" className="sys-btn" onClick={onPaper}>Paper trade</button>
      ) : null}
    </>
  )
}

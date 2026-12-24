'use client'

/**
 * The morning read.
 *
 * Home used to open with two empty rectangles — "No securities on the
 * watchlist yet" and "Nothing opened yet in this browser" — because it was
 * built entirely around the reader's own state, and on a first morning there
 * is none. A terminal whose front page is an apology for being new is a
 * terminal nobody opens twice.
 *
 * The market is the one thing that is always there. It does not depend on
 * anyone having done anything, it is different every morning, and it is the
 * question a research terminal is actually opened to answer. So it leads, and
 * the reader's own names sit underneath it.
 *
 * Composed as a tape rather than a table: five instruments across the panel,
 * each a column of level over move, then a single line of market facts. Each
 * fact is said once: the share of sectors above their average is a count, not
 * also a percentage beside it.
 */

import Link from 'next/link'
import { useEffect, useState } from 'react'

import { Panel, Value } from '@/components/system'
import { readerError } from '@/lib/failure'
import { readResource } from '@/lib/resource'
import { sourceName } from '@/lib/sources'

interface Index {
  symbol: string
  price?: number | null
  change_1d?: number | null
  change_1w?: number | null
  source?: string | null
}

interface Dashboard {
  breadth?: {
    sectors_above_50d?: number | null
    sector_count?: number | null
    sector_expected?: number | null
    leadership?: string | null
    laggard?: string | null
    indexes?: Index[]
  }
  macro?: { regime?: { status?: string; available?: boolean } | string | null }
  generated_at?: string
  /** `unavailable`: nothing in the snapshot could be read. `partial`: some of it. */
  status?: 'complete' | 'partial' | 'unavailable'
}

/** Tagged with nothing: home reads one market, and there is only ever one. */
type Answer = { d: Dashboard } | { error: string }

/** The economic reading in words. The engine's own scale has three steps. */
const ECONOMY: Record<string, string> = { STABLE: 'Stable', ELEVATED: 'Elevated risk', CRITICAL: 'High risk' }

/** "17:07 UTC" today, "Dec 3, 17:07 UTC" on another day. UTC, like every other time on the site. */
function clock(iso: string): string | null {
  const t = new Date(iso)
  if (Number.isNaN(t.getTime())) return null
  const time = t.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' })
  return t.toISOString().slice(0, 10) === new Date().toISOString().slice(0, 10)
    ? `${time} UTC`
    : `${t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}, ${time} UTC`
}

/** What each instrument on the tape follows, so a reader need not know the fund's ticker. */
const FOLLOWS: Record<string, string> = {
  SPY: 'S&P 500', QQQ: 'Nasdaq 100', DIA: 'Dow Jones', IWM: 'Russell 2000', VIX: 'Volatility',
}

export default function MarketBand({ sectors = true }: {
  /** Name the leading and lagging sector. Off where a fuller sector view sits below. */
  sectors?: boolean
} = {}) {
  const [answer, setAnswer] = useState<Answer | null>(null)

  useEffect(() => {
    let alive = true
    readResource<Dashboard>('/api/dashboard', 'snapshot')
      .then((d) => { if (alive) setAnswer({ d }) })
      .catch((e: Error) => { if (alive) setAnswer({ error: e.message }) })
    return () => { alive = false }
  }, [])

  const d = answer && 'd' in answer ? answer.d : null
  // A snapshot with nothing in it is a failure to read the market, not a quiet
  // market: it used to arrive here as an object with null scores and render as
  // a row of dashes beside an "as of" time, as though it had been read.
  const failed = answer && 'error' in answer
    ? answer.error
    : d?.status === 'unavailable' ? 'the market feeds did not answer' : null
  const b = d?.breadth
  const regimeRaw = d?.macro?.regime
  const regime = typeof regimeRaw === 'string'
    ? regimeRaw
    : regimeRaw?.available === false ? null : regimeRaw?.status ?? null
  const economy = regime ? ECONOMY[regime.toUpperCase()] ?? null : null
  const when = d?.generated_at ? clock(d.generated_at) : null

  const indexes = b?.indexes ?? []

  return (
    <Panel
      title="Market"
      subtitle={failed ? 'Not available right now'
        : when ? `As of ${when}${d?.status === 'partial' ? '. Some figures are missing.' : ''}`
          : 'Reading the market…'}
      actions={<Link href="/terminal/market" className="sys-meta sys-meta--strong">Open markets →</Link>}
      flush={!failed}
    >
      {failed ? (
        /* An outage is a sentence, not a box. The rest of home still works and
           a block of its own here would suggest otherwise. */
        <p className="sys-empty">
          Market data could not be loaded: {readerError(failed).toLowerCase()}. Your lists and research below still work.
        </p>
      ) : (
        <>
          {d && !indexes.length ? (
            /* The snapshot answered without index quotes. Placeholders here
               would read as still loading, and nothing more is coming. */
            <div className="band__absent">
              <p className="sys-empty">Index prices did not come back this time. The figures below did.</p>
            </div>
          ) : (
            <div className="band__tape" role="list">
              {indexes.length
                ? indexes.map((i) => (
                  <Link
                    role="listitem"
                    key={i.symbol}
                    href={`/company/${encodeURIComponent(i.symbol)}`}
                    className="tape"
                    title={i.source ? `Via ${sourceName(i.source)}` : undefined}
                  >
                    <span className="tape__sym">{i.symbol}{FOLLOWS[i.symbol] ? <span className="tape__name">{FOLLOWS[i.symbol]}</span> : null}</span>
                    <span className="tape__px"><Value value={i.price ?? null} kind="currency" /></span>
                    <span className="tape__chg">
                      <Value value={i.change_1d ?? null} kind="percent" digits={2} signed tone />
                    </span>
                  </Link>
                ))
                /* Placeholders keep the tape's height so the line of facts below
                   does not jump when the quotes land. They carry the instrument
                   names, which are fixed, and an em dash where the number goes. */
                : ['SPY', 'QQQ', 'DIA', 'IWM', 'VIX'].map((s) => (
                  <span role="listitem" key={s} className="tape tape--pending">
                    <span className="tape__sym">{s}<span className="tape__name">{FOLLOWS[s]}</span></span>
                    <span className="tape__px">—</span>
                    <span className="tape__chg">—</span>
                  </span>
                ))}
            </div>
          )}

          <dl className="band__facts">
            <Fact k="Above their 50-day average">
              {b?.sectors_above_50d != null && b?.sector_count != null
                ? (
                  <span className="band__num">
                    {b.sectors_above_50d} of {b.sector_count} sectors
                    {b.sector_expected != null && b.sector_count < b.sector_expected
                      ? <span className="band__none"> ({b.sector_expected - b.sector_count} not reported)</span>
                      : null}
                  </span>
                )
                : <span className="band__none">—</span>}
            </Fact>
            {sectors ? (
              <>
                <Fact k="Leading, 21 days">{b?.leadership ?? <span className="band__none">—</span>}</Fact>
                <Fact k="Lagging, 21 days">{b?.laggard ?? <span className="band__none">—</span>}</Fact>
              </>
            ) : null}
            <Fact k="Economy">{economy ?? <span className="band__none">not recorded</span>}</Fact>
          </dl>
        </>
      )}
    </Panel>
  )
}

/** One labelled figure in a facts line. Home's paper account uses the same line. */
export function Fact({ k, title, children }: { k: string; title?: string; children: React.ReactNode }) {
  return (
    <div className="band__fact">
      <dt title={title}>{k}</dt>
      <dd>{children}</dd>
    </div>
  )
}
